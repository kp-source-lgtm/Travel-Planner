import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve('src/app');
const normalize = (value) => value.split(path.sep).join('/');
function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(directory, entry.name);
    return entry.isDirectory()
      ? files(name)
      : name.endsWith('.ts') && !name.endsWith('.spec.ts')
        ? [name]
        : [];
  });
}
const sourceFiles = files(root).filter((file) => !normalize(file).includes('/testing/'));
const graph = new Map();
const errors = [];
function allowed(source, dependency) {
  if (source.startsWith('core/domain/')) return dependency.startsWith('core/domain/');
  if (source.startsWith('core/data-access/'))
    return dependency.startsWith('core/domain/') || dependency.startsWith('core/data-access/');
  if (source.startsWith('core/state/'))
    return (
      dependency.startsWith('core/domain/') ||
      dependency.startsWith('core/data-access/') ||
      dependency.startsWith('core/state/')
    );
  if (source.startsWith('core/data/'))
    return dependency.startsWith('core/domain/') || dependency.startsWith('core/data/');
  if (source.startsWith('shared/'))
    return dependency.startsWith('shared/') || dependency.startsWith('core/domain/');
  if (source.startsWith('features/activities/'))
    return (
      dependency.startsWith('features/activities/') ||
      dependency.startsWith('shared/') ||
      dependency.startsWith('core/domain/')
    );
  if (source.startsWith('features/'))
    return (
      !dependency.startsWith('core/data-access/') &&
      !dependency.startsWith('core/data/') &&
      !dependency.startsWith('testing/')
    );
  return !dependency.startsWith('testing/');
}
for (const file of sourceFiles) {
  const source = normalize(path.relative(root, file));
  const ast = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const imports = [];
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      imports.push(node.moduleSpecifier.text);
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    )
      imports.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const dependencies = [];
  for (const specifier of imports) {
    if (!specifier.startsWith('.')) {
      if (source.startsWith('core/domain/'))
        errors.push(source + ' must remain framework-independent: ' + specifier);
      continue;
    }
    const destination = path.resolve(path.dirname(file), specifier + '.ts');
    const dependency = normalize(path.relative(root, destination));
    if (!fs.existsSync(destination))
      errors.push(source + ' has an unresolved import: ' + specifier);
    if (!allowed(source, dependency)) errors.push(source + ' must not depend on ' + dependency);
    dependencies.push(dependency);
  }
  graph.set(source, dependencies);
}
const visiting = new Set(),
  visited = new Set();
function visit(file, chain = []) {
  if (visiting.has(file)) {
    errors.push('Dependency cycle: ' + [...chain, file].join(' -> '));
    return;
  }
  if (visited.has(file)) return;
  visiting.add(file);
  for (const dependency of graph.get(file) ?? []) visit(dependency, [...chain, file]);
  visiting.delete(file);
  visited.add(file);
}
for (const file of graph.keys()) visit(file);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else
  console.log(
    'Architecture checks passed for ' +
      graph.size +
      ' source files: no forbidden imports or dependency cycles.',
  );

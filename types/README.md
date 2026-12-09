# Optional type declarations

The starter and example do not load this folder at runtime. The verification and vendoring tools
read it; an app using the starter does not need it unless it wants the optional types.

It exists for a project that type-checks its own code and imports the starter's modules. Each
`packages/<name>/src/<file>.mjs` has a `types/<name>/<file>.d.mts` describing the same exports.

To use it, put each declaration file beside the module it describes when you copy the modules into
your project (`index.d.mts` next to `index.mjs`). TypeScript then finds the types from an ordinary
relative import of the `.mjs` file. The `ui` declarations import the `dom` ones from
`../dom/index.mjs`, so keep the package folders as siblings.

`node tool/check_types.mjs` fails when a module exports a value its declaration file lacks, or the
reverse. It compares names only. When you change what a function accepts or returns, edit its
declaration by hand in the same commit.

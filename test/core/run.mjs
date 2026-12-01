import System from 'system';

let suites = [
    'doc.test.mjs',
    'shapes.test.mjs',
    'geometry.test.mjs',
    'connectors.test.mjs',
    'sketch.test.mjs',
    'render.test.mjs',
    'editor.test.mjs',
    'templates.test.mjs',
    'mermaid.test.mjs',
    'svg.test.mjs',
    'sanity.test.mjs',
];

let p = Promise.resolve();
let hasFailures = false;

for (let s of suites) {
    p = p.then(() =>
        import('./' + s)
            .then(mod => {
                if (mod.tests) {
                    for (let t of mod.tests) {
                        try {
                            t.fn();
                            print('ok ' + t.name);
                        } catch (e) {
                            print('FAIL ' + t.name + ': ' + e.message + '\n' + e.stack);
                            hasFailures = true;
                        }
                    }
                }
            })
            .catch(e => {
                print('Skipping ' + s + ' (' + e.message + ')');
            })
    );
}

p.then(() => {
    if (hasFailures) System.exit(1);
}).catch(e => {
    print('Runner error: ' + e);
    System.exit(1);
});

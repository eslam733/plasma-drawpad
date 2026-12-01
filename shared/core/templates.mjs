function itemId(newId) {
    return typeof newId === 'function' ? newId() : 'item-' + Math.random().toString(36).slice(2, 8);
}

function box(newId, type, id, x, y, w, h, text, style) {
    return {
        id: id || itemId(newId),
        type: type,
        x: x,
        y: y,
        w: w,
        h: h,
        rot: 0,
        text: text || '',
        style: style || {},
    };
}

function link(newId, from, to, text, route) {
    return {
        id: itemId(newId),
        type: 'connector',
        from: {shape: from, anchor: 'auto'},
        to: {shape: to, anchor: 'auto'},
        route: route || 'elbow',
        startHead: 'none',
        endHead: 'arrow',
        text: text || '',
        style: {stroke: '#64748b', width: 1.5},
    };
}

function threeTier(newId) {
    var items = [
        box(newId, 'frame', null, -480, -176, 960, 128, 'Presentation', {stroke: '#0090ff', dash: 'dashed'}),
        box(newId, 'browser', 'browser', -400, -128, 160, 64, 'Web client', {
            stroke: '#0090ff',
            fill: 'tint',
        }),
        box(newId, 'phone', 'phone', -160, -128, 96, 64, 'Mobile', {stroke: '#0090ff', fill: 'tint'}),
        box(newId, 'loadbalancer', 'edge', 120, -128, 180, 64, 'API gateway', {
            stroke: '#0090ff',
            fill: 'tint',
        }),
        box(newId, 'frame', null, -480, 16, 960, 128, 'Application', {stroke: '#16a34a', dash: 'dashed'}),
        box(newId, 'server', 'app', -160, 64, 200, 64, 'App services', {stroke: '#16a34a', fill: 'tint'}),
        box(newId, 'cache', 'cache', 160, 64, 144, 64, 'Cache', {stroke: '#16a34a', fill: 'tint'}),
        box(newId, 'frame', null, -480, 208, 960, 128, 'Data', {stroke: '#9333ea', dash: 'dashed'}),
        box(newId, 'db', 'db', -80, 256, 160, 80, 'Primary DB', {stroke: '#9333ea', fill: 'tint'}),
        box(newId, 'queue', 'jobs', 208, 256, 160, 80, 'Jobs', {stroke: '#9333ea', fill: 'tint'}),
    ];
    return items.concat([
        link(newId, 'browser', 'edge', 'HTTPS'),
        link(newId, 'phone', 'edge'),
        link(newId, 'edge', 'app'),
        link(newId, 'app', 'cache'),
        link(newId, 'app', 'db'),
        link(newId, 'app', 'jobs', 'async'),
    ]);
}

function microservices(newId) {
    var items = [
        box(newId, 'cloud', 'users', -560, -32, 160, 80, 'Users', {stroke: '#0090ff', fill: 'tint'}),
        box(newId, 'loadbalancer', 'gateway', -320, -32, 180, 80, 'Gateway', {
            stroke: '#0090ff',
            fill: 'tint',
        }),
        box(newId, 'server', 'catalog', -32, -160, 180, 80, 'Catalog', {stroke: '#16a34a', fill: 'tint'}),
        box(newId, 'server', 'orders', -32, -32, 180, 80, 'Orders', {stroke: '#16a34a', fill: 'tint'}),
        box(newId, 'server', 'billing', -32, 96, 180, 80, 'Billing', {stroke: '#16a34a', fill: 'tint'}),
        box(newId, 'db', 'catalog-db', 280, -160, 160, 80, 'Catalog DB', {stroke: '#9333ea', fill: 'tint'}),
        box(newId, 'db', 'orders-db', 280, -32, 160, 80, 'Orders DB', {stroke: '#9333ea', fill: 'tint'}),
        box(newId, 'db', 'billing-db', 280, 96, 160, 80, 'Billing DB', {stroke: '#9333ea', fill: 'tint'}),
    ];
    return items.concat([
        link(newId, 'users', 'gateway'),
        link(newId, 'gateway', 'catalog'),
        link(newId, 'gateway', 'orders'),
        link(newId, 'gateway', 'billing'),
        link(newId, 'catalog', 'catalog-db'),
        link(newId, 'orders', 'orders-db'),
        link(newId, 'billing', 'billing-db'),
    ]);
}

function eventDriven(newId) {
    var items = [
        box(newId, 'actor', 'client', -480, -32, 120, 96, 'Client', {stroke: '#0090ff'}),
        box(newId, 'server', 'api', -240, -32, 180, 80, 'API', {stroke: '#0090ff', fill: 'tint'}),
        box(newId, 'queue', 'bus', 48, -32, 200, 80, 'Event bus', {stroke: '#f97316', fill: 'tint'}),
        box(newId, 'server', 'worker-a', 352, -144, 180, 80, 'Search worker', {
            stroke: '#16a34a',
            fill: 'tint',
        }),
        box(newId, 'server', 'worker-b', 352, 0, 180, 80, 'Email worker', {stroke: '#16a34a', fill: 'tint'}),
        box(newId, 'db', 'read-model', 352, 144, 180, 80, 'Read model', {stroke: '#9333ea', fill: 'tint'}),
    ];
    return items.concat([
        link(newId, 'client', 'api'),
        link(newId, 'api', 'bus', 'publish'),
        link(newId, 'bus', 'worker-a', 'consume'),
        link(newId, 'bus', 'worker-b', 'consume'),
        link(newId, 'worker-a', 'read-model', 'update'),
        link(newId, 'worker-b', 'read-model'),
    ]);
}

function cqrs(newId) {
    var items = [
        box(newId, 'actor', 'user', -520, -32, 120, 96, 'User', {stroke: '#0090ff'}),
        box(newId, 'server', 'commands', -280, -128, 180, 80, 'Command API', {
            stroke: '#0090ff',
            fill: 'tint',
        }),
        box(newId, 'server', 'queries', -280, 64, 180, 80, 'Query API', {stroke: '#0090ff', fill: 'tint'}),
        box(newId, 'server', 'handler', 16, -128, 180, 80, 'Command handler', {
            stroke: '#16a34a',
            fill: 'tint',
        }),
        box(newId, 'db', 'write', 288, -128, 160, 80, 'Write model', {stroke: '#9333ea', fill: 'tint'}),
        box(newId, 'queue', 'events', 16, 64, 180, 80, 'Domain events', {stroke: '#f97316', fill: 'tint'}),
        box(newId, 'db', 'read', 288, 64, 160, 80, 'Read model', {stroke: '#9333ea', fill: 'tint'}),
    ];
    return items.concat([
        link(newId, 'user', 'commands'),
        link(newId, 'user', 'queries'),
        link(newId, 'commands', 'handler'),
        link(newId, 'handler', 'write'),
        link(newId, 'handler', 'events', 'publish'),
        link(newId, 'events', 'read', 'project'),
        link(newId, 'queries', 'read'),
    ]);
}

export var TEMPLATES = [
    {id: 'three-tier', name: 'Three-tier application', build: threeTier},
    {id: 'microservices', name: 'Microservices', build: microservices},
    {id: 'event-driven', name: 'Event-driven system', build: eventDriven},
    {id: 'cqrs', name: 'CQRS', build: cqrs},
];

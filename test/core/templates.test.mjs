import {TEMPLATES} from '../../shared/core/templates.mjs';

export var tests = [
    {
        name: 'provides all four built-in templates',
        fn: function () {
            if (
                TEMPLATES.length !== 4 ||
                TEMPLATES.map(function (t) {
                    return t.id;
                }).join(',') !== 'three-tier,microservices,event-driven,cqrs'
            ) {
                throw new Error('template catalog mismatch');
            }
        },
    },
    {
        name: 'builds readable bound diagrams',
        fn: function () {
            var items = TEMPLATES[0].build(function () {
                return 'id-' + Math.random().toString(36).slice(2);
            });
            var ids = {};
            items.forEach(function (item) {
                ids[item.id] = true;
            });
            if (
                !items.some(function (item) {
                    return item.type === 'connector';
                })
            ) {
                throw new Error('missing connectors');
            }
            items
                .filter(function (item) {
                    return item.type === 'connector';
                })
                .forEach(function (item) {
                    if (!ids[item.from.shape] || !ids[item.to.shape]) {
                        throw new Error('unbound connector');
                    }
                });
        },
    },
];

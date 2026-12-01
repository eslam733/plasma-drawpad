var OPEN = {'[': ']', '(': ')', '{': '}', '/': '/', '>': ']'};

function makeId(newId) {
    return typeof newId === 'function' ? newId() : 'm-' + Math.random().toString(36).slice(2, 9);
}

function nodeSize(type) {
    if (type === 'db') {
        return [120, 80];
    }
    if (type === 'diamond') {
        return [140, 90];
    }
    return [140, 64];
}

function nodeDefinition(id, inside) {
    var text = inside.trim();
    var type = 'rect';
    var style = {};
    if (text.indexOf('([') === 0) {
        type = 'rect';
        style.radius = 999;
        text = text.slice(2, -2);
    } else if (text.indexOf('[(') === 0) {
        type = 'db';
        text = text.slice(2, -2).trim();
    } else if (text.charAt(0) === '[' && text.charAt(text.length - 1) === ']') {
        text = text.slice(1, -1);
    } else if (text.indexOf('((') === 0) {
        type = 'ellipse';
        text = text.slice(2, -2);
    } else if (text.indexOf('{{') === 0) {
        type = 'hexagon';
        text = text.slice(2, -2);
    } else if (text.indexOf('{') === 0) {
        type = 'diamond';
        text = text.slice(1, -1);
    } else if (text.indexOf('[/') === 0) {
        type = 'parallelogram';
        text = text.slice(2, -2);
    } else if (text.indexOf('>') === 0) {
        type = 'rect';
        text = text.slice(1, -1);
    } else if (text.indexOf('(') === 0) {
        style.radius = 16;
        text = text.slice(1, -1);
    }
    return {id: id, type: type, text: text.trim(), style: style};
}

function readNode(line, start) {
    var i = start;
    while (i < line.length && /\s/.test(line.charAt(i))) {
        i += 1;
    }
    var match = /^[A-Za-z_][\w:-]*/.exec(line.slice(i));
    if (!match) {
        return null;
    }
    var id = match[0];
    i += id.length;
    if (!OPEN[line.charAt(i)]) {
        return {id: id, end: i, shape: null};
    }
    var open = line.charAt(i);
    var close = OPEN[open];
    var begin = i;
    i += 1;
    while (i < line.length && line.charAt(i) !== close) {
        i += 1;
    }
    if (i >= line.length) {
        return null;
    }
    if (open === '(' && line.charAt(begin + 1) === '[') {
        i += 1;
        while (i < line.length && line.charAt(i) !== ']') {
            i += 1;
        }
    }
    return {id: id, end: i + 1, shape: line.slice(begin, i + 1)};
}

function edgeAt(line, pos) {
    var rest = line.slice(pos);
    var labeled = /^--\s*([^\n-]+?)\s*-->/i.exec(rest);
    if (labeled) {
        return {end: pos + labeled[0].length, op: '-->', text: labeled[1].trim()};
    }
    var pipe = /^-->\|([^|]*)\|/.exec(rest);
    if (pipe) {
        return {end: pos + pipe[0].length, op: '-->', text: pipe[1].trim()};
    }
    var op = /^(-->|---|-\.->|==>)/.exec(rest);
    if (!op) {
        return null;
    }
    return {end: pos + op[0].length, op: op[1], text: ''};
}

function parseLine(line, newId, nodes, edges, errorLine) {
    var scanLine = line.replace(/\|[^|]*\|/g, function (value) {
        return value.replace(/./g, ' ');
    });
    var tokenPattern =
        /[A-Za-z_][\w:-]*(?:\(\[[^\]]*\]\)|\[[^\]]*\]|\(\([^)]*\)\)|\{\{[^}]*\}\}|\{[^}]*\}|\/[^/]*\/|>[^\]]*\]|\([^)]*\))?/g;
    var tokens = [];
    var match;
    while ((match = tokenPattern.exec(scanLine))) {
        tokens.push({
            id: match[0].match(/^[A-Za-z_][\w:-]*/)[0],
            shape: match[0].slice(match[0].match(/^[A-Za-z_][\w:-]*/)[0].length),
            start: match.index,
            end: tokenPattern.lastIndex,
        });
    }
    if (!tokens.length) {
        return 'unparseable line ' + errorLine;
    }
    tokens.forEach(function (token) {
        if (!nodes[token.id]) {
            nodes[token.id] = nodeDefinition(token.id, token.shape || '[' + token.id + ']');
        }
    });
    for (var index = 1; index < tokens.length; index += 1) {
        var between = line.slice(tokens[index - 1].end, tokens[index].start);
        var edge = /(-\.->|==>|---|-->|--\s*([^\n-]+?)\s*-->)/.exec(between);
        if (!edge) {
            return 'unparseable line ' + errorLine;
        }
        var text = '';
        var pipe = /-->\|([^|]*)\|/.exec(between);
        if (pipe) {
            text = pipe[1].trim();
        } else if (edge[2]) {
            text = edge[2].trim();
        }
        edges.push({from: tokens[index - 1].id, to: tokens[index].id, text: text, op: edge[1]});
    }
    return null;
}

function layout(nodes, edges, direction) {
    var ids = Object.keys(nodes);
    var rank = {};
    ids.forEach(function (id) {
        rank[id] = 0;
    });
    for (var pass = 0; pass < ids.length; pass += 1) {
        edges.forEach(function (edge) {
            if (rank[edge.to] < rank[edge.from] + 1) {
                rank[edge.to] = rank[edge.from] + 1;
            }
        });
    }
    var groups = {};
    ids.forEach(function (id) {
        var r = rank[id];
        (groups[r] || (groups[r] = [])).push(id);
    });
    Object.keys(groups).forEach(function (r) {
        groups[r].sort();
    });
    var maxRank = 0;
    Object.keys(groups).forEach(function (r) {
        if (+r > maxRank) {
            maxRank = +r;
        }
    });
    var isLR = direction === 'LR' || direction === 'RL';
    var gap = isLR ? 120 : 100;
    var rankPrimary = {};
    var currentPrimary = 0;
    for (var r = 0; r <= maxRank; r += 1) {
        var group = groups[r] || [];
        var maxExtent = 0;
        group.forEach(function (id) {
            var size = nodeSize(nodes[id].type);
            var extent = isLR ? size[0] : size[1];
            if (extent > maxExtent) {
                maxExtent = extent;
            }
        });
        if (r > 0) {
            var prevGroup = groups[r - 1] || [];
            var prevMaxExtent = 0;
            prevGroup.forEach(function (id) {
                var size = nodeSize(nodes[id].type);
                var extent = isLR ? size[0] : size[1];
                if (extent > prevMaxExtent) {
                    prevMaxExtent = extent;
                }
            });
            currentPrimary += prevMaxExtent / 2 + gap + maxExtent / 2;
        }
        rankPrimary[r] = currentPrimary;
    }
    ids.forEach(function (id) {
        var size = nodeSize(nodes[id].type);
        var r = rank[id];
        var index = groups[r].indexOf(id);
        var cross = 0;
        for (var i = 1; i <= index; i += 1) {
            var prevId = groups[r][i - 1];
            var currId = groups[r][i];
            var prevSize = nodeSize(nodes[prevId].type);
            var currSize = nodeSize(nodes[currId].type);
            var prevCrossExtent = isLR ? prevSize[1] : prevSize[0];
            var currCrossExtent = isLR ? currSize[1] : currSize[0];
            cross += Math.max(prevCrossExtent, currCrossExtent) + 60;
        }
        var primary = rankPrimary[r];
        var x = isLR ? primary : cross;
        var y = isLR ? cross : primary;
        if (direction === 'BT') {
            y = rankPrimary[maxRank] - primary;
        } else if (direction === 'RL') {
            x = rankPrimary[maxRank] - primary;
        }
        nodes[id].x = x - size[0] / 2;
        nodes[id].y = y - size[1] / 2;
        nodes[id].w = size[0];
        nodes[id].h = size[1];
        nodes[id].rot = 0;
    });
}

export function parseMermaid(text, newId) {
    var nodes = {};
    var edges = [];
    var frames = [];
    var stack = [];
    var lines = String(text || '').split(/\r?\n/);
    var direction = 'TD';
    var error = null;
    lines.forEach(function (raw, index) {
        var line = raw.trim();
        if (!line || line.indexOf('%%') === 0) {
            return;
        }
        if (/^(flowchart|graph)\s+/i.test(line)) {
            direction = line.split(/\s+/)[1].toUpperCase();
            return;
        }
        var sub = /^subgraph\s+(?:([^\s\[\]]+)\s*\[([^\]]+)\]|(.+))/i.exec(line);
        if (sub) {
            stack.push({id: sub[1] || sub[3], title: sub[2] || sub[3], members: []});
            return;
        }
        if (/^end$/i.test(line)) {
            if (stack.length) {
                frames.push(stack.pop());
            } else if (!error) {
                error = 'unparseable line ' + (index + 1);
            }
            return;
        }
        var before = Object.keys(nodes);
        var lineError = parseLine(line, newId, nodes, edges, index + 1);
        if (lineError && !error) {
            error = lineError;
        }
        var after = Object.keys(nodes);
        if (stack.length) {
            after.forEach(function (id) {
                if (before.indexOf(id) < 0 && stack[stack.length - 1].members.indexOf(id) < 0) {
                    stack[stack.length - 1].members.push(id);
                }
            });
        }
    });
    while (stack.length) {
        frames.push(stack.pop());
        if (!error) {
            error = 'unparseable line missing end';
        }
    }
    layout(nodes, edges, direction);
    var items = Object.keys(nodes).map(function (id) {
        var n = nodes[id];
        return {
            id: makeId(newId),
            type: n.type,
            x: n.x,
            y: n.y,
            w: n.w,
            h: n.h,
            rot: 0,
            text: n.text,
            style: n.style,
            mermaidId: id,
        };
    });
    var byMermaid = {};
    items.forEach(function (item) {
        byMermaid[item.mermaidId] = item;
    });
    frames.forEach(function (frame) {
        var members = frame.members
            .map(function (id) {
                return byMermaid[id];
            })
            .filter(Boolean);
        if (!members.length) {
            return;
        }
        var minX = members[0].x;
        var minY = members[0].y;
        var maxX = minX + members[0].w;
        var maxY = minY + members[0].h;
        members.forEach(function (m) {
            minX = Math.min(minX, m.x);
            minY = Math.min(minY, m.y);
            maxX = Math.max(maxX, m.x + m.w);
            maxY = Math.max(maxY, m.y + m.h);
        });
        items.push({
            id: makeId(newId),
            type: 'frame',
            x: minX - 32,
            y: minY - 48,
            w: maxX - minX + 64,
            h: maxY - minY + 80,
            rot: 0,
            text: frame.title,
            style: {dash: 'dashed'},
        });
    });
    edges.forEach(function (edge) {
        if (byMermaid[edge.from] && byMermaid[edge.to]) {
            items.push({
                id: makeId(newId),
                type: 'connector',
                from: {shape: byMermaid[edge.from].id, anchor: 'auto'},
                to: {shape: byMermaid[edge.to].id, anchor: 'auto'},
                route: 'straight',
                startHead: 'none',
                endHead: 'arrow',
                text: edge.text,
                style: edge.op === '-.->' ? {dash: 'dashed'} : edge.op === '==>' ? {width: 4} : {},
            });
        }
    });
    return {items: items, error: error};
}

export function toMermaid(items) {
    var boxes = items.filter(function (item) {
        return (
            item.type !== 'connector' && item.type !== 'text' && item.type !== 'pen' && item.type !== 'image'
        );
    });
    var lines = ['flowchart LR'];
    boxes.forEach(function (item) {
        var shape = '[' + (item.text || item.id) + ']';
        if (item.type === 'ellipse') {
            shape = '((' + (item.text || item.id) + '))';
        } else if (item.type === 'diamond') {
            shape = '{' + (item.text || item.id) + '}';
        } else if (item.type === 'db') {
            shape = '[(' + (item.text || item.id) + ')]';
        } else if (item.type === 'hexagon') {
            shape = '{{' + (item.text || item.id) + '}}';
        } else if (item.type === 'parallelogram') {
            shape = '[/' + (item.text || item.id) + '/]';
        } else if (item.style && item.style.radius === 999) {
            shape = '([' + (item.text || item.id) + '])';
        } else if (item.style && item.style.radius === 16) {
            shape = '(' + (item.text || item.id) + ')';
        }
        lines.push('    ' + item.id + shape);
    });
    items
        .filter(function (item) {
            return item.type === 'connector' && item.from && item.to;
        })
        .forEach(function (item) {
            var label = item.text ? '|' + item.text + '|' : '';
            var op =
                item.style && item.style.dash === 'dashed'
                    ? '-.->'
                    : item.style && item.style.width === 4
                      ? '==>'
                      : '-->';
            lines.push('    ' + item.from.shape + ' ' + op + label + ' ' + item.to.shape);
        });
    return lines.join('\n');
}

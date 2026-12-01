import {Editor} from '../../shared/core/editor.mjs';

function measure(text, size, bold) {
    return text.length * size * 0.6;
}

function getEd() {
    let ed = new Editor({measure});
    ed.setViewport(800, 600);
    return ed;
}

export const tests = [
    {
        name: 'editor tools creation',
        fn: () => {
            let ed = getEd();
            let tools = ['rect', 'ellipse', 'diamond', 'db', 'note', 'frame'];
            let time = 1000;
            for (let t of tools) {
                ed.command('setTool', t);
                ed.pointerDown(100, 100, {time});
                ed.pointerUp(100, 100, {time: time + 10});
                time += 1000;
            }
            if (ed.items.length !== tools.length) throw new Error('Expected ' + tools.length + ' items');
        },
    },
    {
        name: 'editor text tool',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'text');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            if (ed.items.length !== 1) throw new Error('Expected text item');
            if (!ed.editing) throw new Error('Expected text edit active');
            ed.command('commitText', 'hello');
            if (ed.items[0].text !== 'hello') throw new Error('Text not committed');
        },
    },
    {
        name: 'editor undo redo counts',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            let id = ed.items[0].id;
            ed.command('undo');
            if (ed.items.length !== 0) throw new Error('Undo failed');
            ed.command('redo');
            if (ed.items.length !== 1 || ed.items[0].id !== id) throw new Error('Redo failed');
        },
    },
    {
        name: 'editor select and delete',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            ed.command('setTool', 'select');
            ed.pointerDown(10, 10, {time: 2000});
            ed.pointerUp(10, 10, {time: 2010});
            if (ed.selection.length !== 1) throw new Error('Select failed');
            ed.command('delete');
            if (ed.items.length !== 0) throw new Error('Delete failed');
        },
    },
    {
        name: 'editor marquee select',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            ed.command('setTool', 'select');
            ed.pointerDown(0, 0, {time: 2000});
            ed.pointerMove(200, 200, {time: 2010});
            ed.pointerUp(200, 200, {time: 2020});
            if (ed.selection.length !== 1) throw new Error('Marquee failed');
        },
    },
    {
        name: 'editor groups',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            ed.pointerDown(500, 500, {time: 2000});
            ed.pointerUp(500, 500, {time: 2010}); // far away so they don't overlap
            ed.command('selectAll');
            ed.command('group');
            if (!ed.items[0].group || ed.items[0].group !== ed.items[1].group)
                throw new Error('Group failed');
            ed.command('deselect');
            ed.command('setTool', 'select');
            ed.pointerDown(10, 10, {time: 3000});
            ed.pointerUp(10, 10, {time: 3010});
            if (ed.selection.length !== 2) throw new Error('Group selection failed');
        },
    },
    {
        name: 'editor frames carry contained items',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(150, 150, {time: 1000});
            ed.pointerUp(150, 150, {time: 1010});
            ed.command('setTool', 'frame');
            ed.pointerDown(0, 0, {time: 2000});
            ed.pointerMove(300, 300, {time: 2010});
            ed.pointerUp(300, 300, {time: 2020});
            ed.command('setTool', 'select');
            ed.pointerDown(10, 10, {time: 3000}); // select frame
            ed.pointerMove(20, 20, {time: 3010}); // move
            ed.pointerUp(20, 20, {time: 3020});
            let rect = ed.items[0];
            if (rect.x === 70) throw new Error("Frame didn't carry contained item");
        },
    },
    {
        name: 'editor locks',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            let initialX = ed.items[0].x;
            ed.command('lock');
            ed.command('setTool', 'select');
            ed.pointerDown(10, 10, {time: 2000});
            ed.pointerMove(50, 50, {time: 2010});
            ed.pointerUp(50, 50, {time: 2020});
            if (ed.items[0].x !== initialX) throw new Error('Locked item moved');
        },
    },
    {
        name: 'editor rotate',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            ed.command('selectAll');
            ed.command('rotate', 90);
            if (ed.items[0].rot !== Math.PI / 2) throw new Error('Rotate failed');
        },
    },
    {
        name: 'editor clipboard copy paste',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            ed.command('selectAll');
            let json = ed.command('copy');
            if (!json) throw new Error('Copy missing output');
            ed.command('deselect');
            ed.command('setTool', 'select');
            ed.command('paste');
            if (ed.items.length !== 2) throw new Error('Paste failed');
            if (ed.items[1].x === ed.items[0].x) throw new Error('Paste offset missing');
        },
    },
    {
        name: 'editor z-order',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            ed.pointerDown(500, 500, {time: 2000});
            ed.pointerUp(500, 500, {time: 2010});
            ed.selection = [ed.items[0].id];
            let id0 = ed.items[0].id;
            ed.command('front');
            if (ed.items[1].id !== id0) throw new Error('Z-order front failed');
        },
    },
    {
        name: 'editor pages',
        fn: () => {
            let ed = getEd();
            ed.command('addPage', 'P2');
            if (ed.doc.pages.length !== 2) throw new Error('addPage failed');
            ed.command('renamePage', {index: 1, name: 'P2_new'});
            if (ed.doc.pages[1].name !== 'P2_new') throw new Error('renamePage failed');
            ed.command('switchPage', 0);
            if (ed.pageIndex !== 0) throw new Error('switchPage failed');
            ed.command('deletePage', 0);
            if (ed.doc.pages.length !== 1) throw new Error('deletePage failed');
        },
    },
    {
        name: 'editor align',
        fn: () => {
            let ed = getEd();
            ed.snapToGrid = false;
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time: 1000});
            ed.pointerUp(10, 10, {time: 1010});
            ed.pointerDown(500, 500, {time: 2000});
            ed.pointerUp(500, 500, {time: 2010});
            ed.command('selectAll');
            ed.command('align', 'left');
            if (ed.items[0].x !== ed.items[1].x) throw new Error('Align left failed');
        },
    },
    {
        name: 'editor distribute',
        fn: () => {
            let ed = getEd();
            ed.snapToGrid = false;
            let time = 1000;
            ed.command('setTool', 'rect');
            ed.pointerDown(10, 10, {time});
            ed.pointerUp(10, 10, {time: time + 10});
            time += 1000;
            ed.pointerDown(100, 10, {time});
            ed.pointerUp(100, 10, {time: time + 10});
            time += 1000;
            ed.pointerDown(50, 10, {time});
            ed.pointerUp(50, 10, {time: time + 10});
            time += 1000;
            ed.command('selectAll');
            ed.command('distribute', 'h');
            if (ed.items[2].x !== -25) throw new Error('Distribute failed: ' + ed.items[2].x);
        },
    },
    {
        name: 'editor connector binding',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            ed.pointerDown(500, 100, {time: 2000});
            ed.pointerUp(500, 100, {time: 2010});
            ed.command('setTool', 'line');
            ed.pointerDown(150, 150, {time: 3000});
            ed.pointerMove(550, 150, {time: 3010});
            ed.pointerUp(550, 150, {time: 3020});
            let conn = ed.items.find(i => i.type === 'connector');
            if (!conn) throw new Error('Connector not created');
            if (!conn.from.shape || !conn.to.shape) throw new Error('Connector not bound');
        },
    },
    {
        name: 'editor delete releases connectors',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            let bid = ed.items[0].id;
            ed.command('setTool', 'line');
            ed.pointerDown(150, 150, {time: 2000});
            ed.pointerUp(300, 300, {time: 2010});
            let conn = ed.items.find(i => i.type === 'connector');
            ed.selection = [bid];
            ed.command('delete');
            if (conn.from.shape) throw new Error('Connector not released');
        },
    },
    {
        name: 'editor double click',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            ed.command('setTool', 'select');
            ed.pointerDown(100, 100, {time: 1050});
            if (!ed.editing) throw new Error('Double click failed');
        },
    },
    {
        name: 'editor duplicate',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            ed.command('selectAll');
            ed.command('duplicate');
            if (ed.items.length !== 2) throw new Error('Duplicate failed');
        },
    },
    {
        name: 'editor keyboard mapping',
        fn: () => {
            let ed = getEd();
            if (!ed.key('a', {})) throw new Error('Key a not mapped');
            if (ed.tool !== 'arrow') throw new Error('T failed');
            if (!ed.key('v', {})) throw new Error('Key v not mapped');
            if (ed.tool !== 'select') throw new Error('V failed');
        },
    },
    {
        name: 'editor keys nudge',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            ed.command('selectAll');
            let oldX = ed.items[0].x;
            ed.key('arrowright', {shift: false});
            if (ed.items[0].x !== oldX + 1) throw new Error('Nudge right failed');
        },
    },
    {
        name: 'editor load toJSON',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            let str = ed.toJSON();
            let ed2 = getEd();
            ed2.load(str);
            if (ed2.items.length !== 1 || ed2.items[0].type !== 'rect') throw new Error('Load failed');
        },
    },
    {
        name: 'editor setStyle',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'rect');
            ed.pointerDown(100, 100, {time: 1000});
            ed.pointerUp(100, 100, {time: 1010});
            ed.command('selectAll');
            ed.command('setStyle', {stroke: '#ff0000'});
            if (ed.items[0].style.stroke !== '#ff0000') throw new Error('setStyle failed');
        },
    },
    {
        name: 'editor insertImage',
        fn: () => {
            let ed = getEd();
            ed.command('insertImage', {src: 'data:fake', w: 100, h: 100});
            if (ed.items.length !== 1 || ed.items[0].type !== 'image') throw new Error('insertImage failed');
            if (ed.items[0].src !== 'data:fake') throw new Error('insertImage src failed');
        },
    },
    {
        name: 'editor importMermaid returns ok and error',
        fn: () => {
            let ed = getEd();
            let res = ed.command('importMermaid', 'flowchart TD\nA --> B\nnot valid');
            if (!res.ok) throw new Error('should be ok when partial items exist');
            if (!res.error) throw new Error('should return error for invalid lines');
            if (ed.items.length < 2) throw new Error('items should be inserted');
        },
    },
    {
        name: 'editor keepAspect on resize and create',
        fn: () => {
            let ed = getEd();
            ed.command('setTool', 'actor');
            ed.pointerDown(10, 10, {button: 'left'});
            ed.pointerMove(110, 60, {button: 'left'}); // 100x50 box, but actor has aspect
            ed.pointerUp(110, 60, {button: 'left'});
            let a = ed.items[0];
            let asp = a.w / a.h;
            if (Math.abs(asp - 96 / 144) > 0.05) throw new Error('aspect not kept on create');
        },
    },
];

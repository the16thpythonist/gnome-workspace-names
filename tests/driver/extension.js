// SPDX-License-Identifier: GPL-2.0-or-later
//
// Test driver for Workspace Names. Only ever loaded by tests/run-headless.sh,
// inside a throwaway headless GNOME Shell. It drives the extension with virtual
// input devices, prints "WSNTEST PASS/FAIL ..." lines and takes screenshots.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const UUID = GLib.getenv('WSN_TEST_UUID');
const OUT = GLib.getenv('WSN_TEST_OUT');

const log = msg => console.log(`WSNTEST ${msg}`);
const check = (what, ok, detail = '') => log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);

const sleep = ms => new Promise(resolve => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    });
});

const wm = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'});
const names = () => wm.get_strv('workspace-names');
const indicator = () => Main.panel.statusArea['workspace-names'];
const activeIndex = () => global.workspace_manager.get_active_workspace_index();
const activate = i => global.workspace_manager.get_workspace_by_index(i).activate(global.get_current_time());

function screenshot(name) {
    return new Promise(resolve => {
        const file = Gio.File.new_for_path(`${OUT}/${name}.png`);
        const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
        new Shell.Screenshot().screenshot(false, stream, (shooter, res) => {
            try {
                shooter.screenshot_finish(res);
            } catch (e) {
                log(`screenshot ${name} failed: ${e}`);
            }
            stream.close(null);
            resolve();
        });
    });
}

let keyboard, pointer;
const now = () => GLib.get_monotonic_time();

function key(keyval, modifiers = []) {
    for (const m of modifiers)
        keyboard.notify_keyval(now(), m, Clutter.KeyState.PRESSED);
    keyboard.notify_keyval(now(), keyval, Clutter.KeyState.PRESSED);
    keyboard.notify_keyval(now(), keyval, Clutter.KeyState.RELEASED);
    for (const m of [...modifiers].reverse())
        keyboard.notify_keyval(now(), m, Clutter.KeyState.RELEASED);
}

function type(text) {
    for (const ch of text)
        key(Clutter.unicode_to_keysym(ch.codePointAt(0)));
}

function click(x, y) {
    pointer.notify_absolute_motion(now(), x, y);
    pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
}

function clickIndicator() {
    const [x, y] = indicator().get_transformed_position();
    const [w, h] = indicator().get_transformed_size();
    click(x + w / 2, y + h / 2);
}

const SUPER = Clutter.KEY_Super_L;
const CTRL = Clutter.KEY_Control_L;

async function run() {
    await sleep(2500);
    const seat = Clutter.get_default_backend().get_default_seat();
    keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    Main.overview.hide();
    await sleep(800);

    const ext = Main.extensionManager.lookup(UUID);
    check('extension is active', ext?.state === 1, `state ${ext?.state} ${ext?.error ?? ''}`);
    check('top-bar indicator exists', !!indicator());

    // Display
    wm.set_strv('workspace-names', ['Thesis writing', '', 'Experiments']);
    activate(0);
    await sleep(400);
    check('named workspace shows its name', indicator()._label.text === 'Thesis writing');
    await screenshot('panel');

    activate(1);
    await sleep(400);
    check('unnamed workspace shows a dimmed placeholder',
        indicator()._label.text === 'Workspace 2' && indicator()._label.opacity < 255);

    // Switch popup
    key(Clutter.KEY_Page_Down, [SUPER]);
    await sleep(250);
    const popupLabel = Main.wm._workspaceSwitcherPopup?.get_child_at_index(0)?._wsnLabel;
    check('switch popup shows the target name', popupLabel?.text === 'Experiments', popupLabel?.text);
    await screenshot('switcher');
    await sleep(1200);

    // Rename: click, type, Enter
    clickIndicator();
    await sleep(300);
    check('click starts editing', indicator().editing);
    key(Clutter.KEY_a, [CTRL]);
    type('Reading');
    await sleep(200);
    await screenshot('editing');
    key(Clutter.KEY_Return);
    await sleep(300);
    check('Enter saves', !indicator().editing && names()[2] === 'Reading', JSON.stringify(names()));

    // Super+F2, Escape cancels
    key(Clutter.KEY_F2, [SUPER]);
    await sleep(300);
    check('Super+F2 starts editing', indicator().editing);
    type('discard me');
    await sleep(200);
    key(Clutter.KEY_Escape);
    await sleep(300);
    check('Escape cancels', !indicator().editing && names()[2] === 'Reading', JSON.stringify(names()));

    // A click elsewhere saves
    clickIndicator();
    await sleep(300);
    key(Clutter.KEY_a, [CTRL]);
    type('Admin');
    await sleep(200);
    click(900, 600);
    await sleep(400);
    check('click elsewhere saves', !indicator().editing && names()[2] === 'Admin', JSON.stringify(names()));
    await sleep(300);
    check('click elsewhere does not reopen the editor', !indicator().editing);

    // An empty name removes it
    key(Clutter.KEY_F2, [SUPER]);
    await sleep(300);
    key(Clutter.KEY_a, [CTRL]);
    key(Clutter.KEY_BackSpace);
    key(Clutter.KEY_Return);
    await sleep(300);
    check('empty name clears it', JSON.stringify(names()) === '["Thesis writing"]' &&
        indicator()._label.text === 'Workspace 3', JSON.stringify(names()));
    check('no grab left behind', Main.modalCount === 0, `modalCount ${Main.modalCount}`);

    // Overview
    wm.set_strv('workspace-names', ['Thesis writing', 'Experiments', 'Reading papers and taking notes']);
    activate(0);
    await sleep(500);
    Main.overview.show();
    await sleep(1800);
    const controls = Main.overview._overview._controls;
    const workspaces = controls._workspacesDisplay._workspacesViews[0]._workspaces;
    check('overview heading on each workspace',
        workspaces.every((ws, i) => ws._wsnLabel?.text === (names()[i] || `Workspace ${i + 1}`)),
        workspaces.map(ws => ws._wsnLabel?.text).join(', '));
    const thumbs = controls._thumbnailsBox._thumbnails;
    check('thumbnail labels only on named workspaces',
        thumbs.every((t, i) => !!t._wsnLabel?.visible === !!names()[i]),
        thumbs.map(t => (t._wsnLabel?.visible ? t._wsnLabel.text : '-')).join(', '));
    await screenshot('overview');

    key(Clutter.KEY_F2, [SUPER]);
    await sleep(300);
    check('Super+F2 works in the overview', indicator().editing);
    key(Clutter.KEY_Escape);
    await sleep(300);
    check('Escape while renaming keeps the overview open', !indicator().editing && Main.overview.visible);
    Main.overview.hide();
    await sleep(1000);

    // Disable and enable again
    Main.extensionManager.disableExtension(UUID);
    await sleep(500);
    check('disable removes the indicator', !indicator());
    key(Clutter.KEY_Page_Down, [SUPER]);
    await sleep(250);
    const plainPopup = Main.wm._workspaceSwitcherPopup?.get_child_at_index(0);
    check('disable restores the plain switch popup', plainPopup && !plainPopup._wsnLabel);
    await sleep(1200);
    Main.extensionManager.enableExtension(UUID);
    await sleep(500);
    check('enable brings the indicator back', !!indicator() && indicator()._label.text === names()[activeIndex()]);
}

export default class TestDriver extends Extension {
    enable() {
        if (this._started)
            return;
        this._started = true;
        run().catch(e => log(`FAIL driver crashed: ${e}\n${e.stack}`)).finally(() => {
            log('DONE');
            global.context.terminate();
        });
    }

    disable() {}
}

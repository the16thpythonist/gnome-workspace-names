// SPDX-License-Identifier: GPL-2.0-or-later
//
// Workspace Names: name your workspaces and see the name in the top bar,
// the workspace-switch popup and the overview.
//
// Names live in GNOME's own org.gnome.desktop.wm.preferences workspace-names,
// indexed by workspace position.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as GrabHelper from 'resource:///org/gnome/shell/ui/grabHelper.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';
import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';

const MAX_NAME_LENGTH = 60;
// Placeholder names ("Workspace 3") are dimmed so real names stand out.
const UNNAMED_OPACITY = 140;
const UNNAMED_POPUP_OPACITY = 180;

function activeIndex() {
    return global.workspace_manager.get_active_workspace_index();
}

// --- name storage ----------------------------------------------------------

class NameStore {
    constructor(onChange) {
        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'});
        this._changedId = this._settings.connect('changed::workspace-names', onChange);
    }

    get(i) {
        return (this._settings.get_strv('workspace-names')[i] ?? '').trim();
    }

    display(i) {
        return this.get(i) || `Workspace ${i + 1}`;
    }

    set(i, name) {
        const names = this._settings.get_strv('workspace-names');
        while (names.length <= i)
            names.push('');
        names[i] = name.trim().slice(0, MAX_NAME_LENGTH);
        while (names.length > 0 && names[names.length - 1] === '')
            names.pop();
        this._settings.set_strv('workspace-names', names);
    }

    destroy() {
        this._settings.disconnect(this._changedId);
        this._settings = null;
    }
}

// --- top bar ---------------------------------------------------------------

const NameIndicator = GObject.registerClass(
class NameIndicator extends PanelMenu.Button {
    _init(names) {
        super._init(0.0, 'Workspace name', true);
        this.add_style_class_name('wsn-indicator');
        this._names = names;
        this._editing = false;
        this._cancelled = false;

        const box = new St.BoxLayout({y_align: Clutter.ActorAlign.CENTER});
        this.add_child(box);

        this._label = new St.Label({
            style_class: 'wsn-label',
            y_align: Clutter.ActorAlign.CENTER,
        });
        box.add_child(this._label);

        this._entry = new St.Entry({
            style_class: 'wsn-entry',
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });
        this._entry.clutter_text.set_max_length(MAX_NAME_LENGTH);
        this._entry.clutter_text.connect('activate', () => this._finish(true));
        box.add_child(this._entry);

        // Connected before GrabHelper's own handler, so it sees Escape first
        // and the ungrab that follows knows the edit was cancelled.
        this.connect('captured-event', (_actor, event) => {
            if (this._editing && event.type() === Clutter.EventType.KEY_PRESS &&
                event.get_key_symbol() === Clutter.KEY_Escape)
                this._cancelled = true;
            return Clutter.EVENT_PROPAGATE;
        });

        this._grabHelper = new GrabHelper.GrabHelper(this, {actionMode: Shell.ActionMode.POPUP});

        const click = new Clutter.ClickGesture();
        this._click = click;
        click.connect('recognize', () => {
            // While editing, clicks elsewhere are routed to this actor by the
            // grab; only a click on the label itself starts an edit.
            const target = global.stage.get_event_actor(click.get_point_event(0));
            if (!this._editing && target && this.contains(target))
                this.startEdit();
        });
        this.add_action(click);

        global.workspace_manager.connectObject(
            'active-workspace-changed', () => this.sync(),
            'notify::n-workspaces', () => this.sync(),
            this);
        this.sync();
    }

    sync() {
        if (this._editing)
            return;
        const i = activeIndex();
        const named = this._names.get(i) !== '';
        this._label.text = this._names.display(i);
        this._label.opacity = named ? 255 : UNNAMED_OPACITY;
        this.accessible_name = `Workspace name: ${this._label.text}. Click to rename.`;
    }

    get editing() {
        return this._editing;
    }

    startEdit() {
        if (this._editing)
            return;
        this._editIndex = activeIndex();
        this._editing = true;
        this._cancelled = false;

        this._entry.text = this._names.get(this._editIndex);
        this._entry.hint_text = `Workspace ${this._editIndex + 1}`;
        // Match the panel's text colour (Yaru's top bar is dark, the overview's is not).
        const fg = this._label.get_theme_node().get_foreground_color();
        const rgb = `${fg.red}, ${fg.green}, ${fg.blue}`;
        this._entry.style = `color: rgb(${rgb}); caret-color: rgb(${rgb}); background-color: rgba(${rgb}, 0.16);`;
        this._label.hide();
        this._entry.show();
        this.add_style_pseudo_class('checked');
        // Let GrabHelper's own click gesture see clicks outside the entry.
        this._click.enabled = false;

        const grabbed = this._grabHelper.grab({
            actor: this._entry,
            focus: this._entry.clutter_text,
            onUngrab: () => this._endEdit(),
        });
        if (!grabbed) {
            this._cancelled = true;
            this._endEdit();
            return;
        }
        this._entry.clutter_text.set_selection(0, this._entry.text.length);
    }

    // Enter saves, Escape cancels, a click anywhere else saves.
    _finish(save) {
        if (!this._editing)
            return;
        this._cancelled = !save;
        this._grabHelper.ungrab({actor: this._entry});
    }

    _endEdit() {
        if (!this._editing)
            return;
        const save = !this._cancelled;
        const text = this._entry.text;
        this._editing = false;
        this._click.enabled = true;
        this._entry.hide();
        this._label.show();
        this.remove_style_pseudo_class('checked');
        if (save && text.trim() !== this._names.get(this._editIndex))
            this._names.set(this._editIndex, text);
        this.sync();
    }

    _onDestroy() {
        if (this._editing) {
            this._cancelled = true;
            this._grabHelper.ungrab({actor: this._entry});
        }
        super._onDestroy();
    }
});

// --- extension -------------------------------------------------------------

export default class WorkspaceNamesExtension extends Extension {
    enable() {
        this._names = new NameStore(() => this._syncAll());
        this._overviewLabels = new Set();

        this._indicator = new NameIndicator(this._names);
        Main.panel.addToStatusArea('workspace-names', this._indicator, 1, 'left');

        this._settings = this.getSettings();
        Main.wm.addKeybinding('rename-workspace', this._settings,
            Meta.KeyBindingFlags.NONE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._indicator?.startEdit());

        // Workspace-switch popup: put the target workspace's name under the dots.
        const names = this._names;
        this._injections = new InjectionManager();
        this._injections.overrideMethod(
            WorkspaceSwitcherPopup.MonitorWorkspaceSwitcherPopup.prototype, 'redisplay',
            original => function (activeWorkspaceIndex) {
                original.call(this, activeWorkspaceIndex);
                try {
                    decorateSwitcher(this, names, activeWorkspaceIndex);
                } catch (e) {
                    console.error(`workspace-names: switcher popup: ${e}`);
                }
            });

        Main.overview.connectObject('showing', () => this._decorateOverview(), this);
        if (Main.overview.visible)
            this._decorateOverview();
    }

    disable() {
        Main.overview.disconnectObject(this);
        this._injections.clear();
        this._injections = null;
        Main.wm.removeKeybinding('rename-workspace');
        this._settings = null;

        for (const label of this._overviewLabels)
            label.destroy();
        this._overviewLabels = null;

        this._indicator.destroy();
        this._indicator = null;
        this._names.destroy();
        this._names = null;
    }

    _syncAll() {
        this._indicator?.sync();
        for (const label of this._overviewLabels ?? [])
            this._updateLabel(label);
    }

    _updateLabel(label) {
        const i = label._wsnWorkspace.index();
        const named = this._names.get(i) !== '';
        label.text = this._names.display(i);
        label.visible = named || !label._wsnNamedOnly;
        if (named)
            label.remove_style_class_name('wsn-unnamed');
        else
            label.add_style_class_name('wsn-unnamed');
    }

    // --- overview ----------------------------------------------------------

    _decorateOverview() {
        try {
            const controls = Main.overview._overview?._controls;
            if (!controls)
                return;
            const state = controls._stateAdjustment;

            const thumbnailBoxes = [controls._thumbnailsBox];
            const views = [];
            for (const v of controls._workspacesDisplay?._workspacesViews ?? []) {
                if (v._workspaces)
                    views.push(v);
                if (v._workspacesView?._workspaces)
                    views.push(v._workspacesView);
                if (v._thumbnails)
                    thumbnailBoxes.push(v._thumbnails);
            }

            for (const view of views) {
                for (const ws of view._workspaces) {
                    if (ws.metaWorkspace && !ws._wsnLabel)
                        this._addTitle(ws, state);
                }
            }
            for (const box of thumbnailBoxes) {
                for (const thumb of box?._thumbnails ?? []) {
                    if (thumb.metaWorkspace && !thumb._wsnLabel)
                        this._addThumbLabel(thumb);
                }
            }
        } catch (e) {
            console.error(`workspace-names: overview: ${e}`);
        }
    }

    _track(owner, label, metaWorkspace, namedOnly = false) {
        label._wsnWorkspace = metaWorkspace;
        label._wsnNamedOnly = namedOnly;
        this._updateLabel(label);
        owner._wsnLabel = label;
        this._overviewLabels.add(label);
        label.connect('destroy', () => {
            this._overviewLabels?.delete(label);
            if (owner._wsnLabel === label)
                delete owner._wsnLabel;
        });
    }

    // Heading centred along the top edge of the big workspace preview. There is
    // too little room above the preview on a ~1080 px high screen, and the
    // top-left and top-right corners are often used by other extensions.
    _addTitle(ws, state) {
        const label = new St.Label({
            style_class: 'wsn-overview-title',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.START,
            x_expand: true,
            y_expand: true,
        });
        ws.add_child(label);
        this._track(ws, label, ws.metaWorkspace);

        // Fade in with the window picker, out towards the desktop or app grid.
        const fade = () => {
            label.opacity = Math.round(255 * Math.max(0, 1 - Math.abs(state.value - 1)));
        };
        state.connectObject('notify::value', fade, label);
        fade();
    }

    // Small label in the bottom-left corner of each thumbnail; unnamed
    // workspaces get none, the thumbnails are too small for placeholders.
    _addThumbLabel(thumb) {
        // WorkspaceThumbnail has a fixed layout: give the label a container
        // the size of the thumbnail, which places it bottom-left and lets it
        // ellipsize when the name is wider than the thumbnail.
        const box = new St.Widget({layout_manager: new Clutter.BinLayout()});
        box.add_constraint(new Clutter.BindConstraint({
            source: thumb, coordinate: Clutter.BindCoordinate.SIZE}));
        const label = new St.Label({
            style_class: 'wsn-thumb-label',
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.END,
            x_expand: true,
            y_expand: true,
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        box.add_child(label);
        thumb.add_child(box);
        this._track(thumb, label, thumb.metaWorkspace, true);
        label.connect('destroy', () => box.destroy());
    }
}

// --- workspace-switch popup ------------------------------------------------

function decorateSwitcher(popup, names, activeWorkspaceIndex) {
    if (!popup._wsnLabel) {
        // Wrap the row of dots in a vertical box that carries the popup's
        // background, and put the name under the dots.
        const list = popup._list;
        popup.remove_child(list);
        list.remove_style_class_name('workspace-switcher');
        list.add_style_class_name('wsn-dots');

        const box = new St.BoxLayout({
            style_class: 'workspace-switcher wsn-switcher',
            orientation: Clutter.Orientation.VERTICAL,
        });
        box.add_child(list);
        popup._wsnLabel = new St.Label({
            style_class: 'wsn-switcher-label',
            x_align: Clutter.ActorAlign.CENTER,
        });
        box.add_child(popup._wsnLabel);
        popup.add_child(box);
    }
    popup._wsnLabel.text = names.display(activeWorkspaceIndex);
    popup._wsnLabel.opacity = names.get(activeWorkspaceIndex) ? 255 : UNNAMED_POPUP_OPACITY;
}

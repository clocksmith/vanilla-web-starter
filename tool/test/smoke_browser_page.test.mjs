import { afterEach, describe, expect, it } from '../browser_test_lib.mjs';
import { pageHelpers } from '../smoke_browser_helpers.mjs';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('pageHelpers', () => {
  it('finds elements by accessible role and name', () => {
    document.body.innerHTML = `
      <h2>Inbox</h2>
      <a href="/x">Open  thread</a><a>Not a link</a>
      <button>Send</button><button aria-label="Close panel">x</button>
      <button aria-labelledby="t1 t2">ignored</button><span id="t1">Archive</span><span id="t2">all</span>
      <div role="button">Custom</div>
      <label for="q">Search mail</label><input id="q" type="search" />
      <label>Note <textarea></textarea></label>
      <input placeholder="Your name" /><input type="checkbox" aria-label="Done" />
      <input type="submit" value="Go" /><select aria-label="Folder"><option>One</option></select>
      <img alt="Logo" /><img alt="" /><button hidden>Hidden</button>`;
    const helpers = pageHelpers();
    const names = (target) => helpers.findAll(target).map((el) => helpers.nameOf(el));
    expect(names({ role: 'button' })).toEqual([
      'Send',
      'Close panel',
      'Archive all',
      'Custom',
      'Go',
    ]);
    expect(names({ role: 'button', name: 'Close panel' })).toEqual(['Close panel']);
    expect(names({ role: 'button', name: 'Close' })).toEqual([]);
    expect(names({ role: 'button', name: 'Close', exact: false })).toEqual(['Close panel']);
    expect(names({ role: 'button', nameSource: '^(send|go)$', nameFlags: 'i' })).toEqual([
      'Send',
      'Go',
    ]);
    expect(names({ role: 'link' })).toEqual(['Open thread']);
    expect(names({ role: 'heading', name: 'Inbox' })).toEqual(['Inbox']);
    expect(names({ role: 'searchbox' })).toEqual(['Search mail']);
    expect(names({ role: 'textbox' })).toEqual(['Note', 'Your name']);
    expect(names({ role: 'checkbox' })).toEqual(['Done']);
    expect(names({ role: 'combobox' })).toEqual(['Folder']);
    expect(names({ role: 'img' })).toEqual(['Logo']);
    expect(helpers.findAll('button').length).toBe(3);
    expect(helpers.findAll({ role: 'button', name: 'Hidden' })).toEqual([]);
  });

  it('lists the elements Tab should reach, once per radio group', () => {
    document.body.innerHTML = `
      <a href="/x">Link</a><button>Go</button><button disabled>Off</button>
      <input type="hidden" /><input aria-label="Name" />
      <input type="radio" name="plan" aria-label="A" /><input type="radio" name="plan" aria-label="B" />
      <div tabindex="0">Row</div><div tabindex="-1">Skipped</div>
      <div inert><button>Inert</button></div><button hidden>Hidden</button>`;
    const helpers = pageHelpers();
    expect(helpers.tabStops().map((stop) => stop.description)).toEqual([
      '<a> role=link "Link"',
      '<button> role=button "Go"',
      '<input> role=textbox "Name"',
      '<input> role=radio "A"',
      '<div> "Row"',
    ]);
    document.querySelector('[aria-label="B"]').focus();
    expect(helpers.activeStop().id).toBe('radio:plan');
    expect(helpers.editable().isField).toBe(false);
    document.querySelector('[aria-label="Name"]').focus();
    expect(helpers.editable()).toEqual({
      isField: true,
      description: '<input> role=textbox "Name"',
    });
  });
});

import { describe, expect, it } from 'vitest';
import {
  injectWikilinksIntoBlocks,
  replaceWikilinksWithPlaceholders,
  restoreWikilinkPlaceholders,
} from './wikilinkResolver';

describe('wikilinkResolver table checkboxes', () => {
  it('converts [ ], [x], and [X] inside table cells to checkbox inline nodes and restores them losslessly', () => {
    const blocks = [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            {
              cells: [
                { type: 'tableCell', content: [{ type: 'text', text: 'Role', styles: {} }] },
                { type: 'tableCell', content: [{ type: 'text', text: 'Wait', styles: {} }] },
                { type: 'tableCell', content: [{ type: 'text', text: 'Process', styles: {} }] },
                { type: 'tableCell', content: [{ type: 'text', text: 'Done', styles: {} }] },
              ],
            },
            {
              cells: [
                {
                  type: 'tableCell',
                  content: [{ type: 'text', text: 'Coding of Champion 2026', styles: {} }],
                },
                { type: 'tableCell', content: [{ type: 'text', text: '[ ]', styles: {} }] },
                { type: 'tableCell', content: [{ type: 'text', text: '[x]', styles: {} }] },
                { type: 'tableCell', content: [{ type: 'text', text: '[X]', styles: {} }] },
              ],
            },
          ],
        },
      },
    ];

    const injected = injectWikilinksIntoBlocks(blocks);
    const dataRowCells = injected[0].content.rows[1].cells;

    expect(dataRowCells[1].content).toEqual([{ type: 'checkbox', props: { checked: false } }]);
    expect(dataRowCells[2].content).toEqual([{ type: 'checkbox', props: { checked: true } }]);
    expect(dataRowCells[3].content).toEqual([{ type: 'checkbox', props: { checked: true } }]);

    const replaced = replaceWikilinksWithPlaceholders(injected);
    const waitToken = (replaced.blocks[0].content.rows[1].cells[1].content[0] as { text: string })
      .text;
    const processToken = (
      replaced.blocks[0].content.rows[1].cells[2].content[0] as { text: string }
    ).text;
    const doneToken = (replaced.blocks[0].content.rows[1].cells[3].content[0] as { text: string })
      .text;

    const fakeSerialized = `| Coding of Champion 2026 | ${waitToken} | ${processToken} | ${doneToken} |`;
    const restored = restoreWikilinkPlaceholders(fakeSerialized, replaced.tokenMap);
    expect(restored).toBe('| Coding of Champion 2026 | [ ] | [x] | [x] |');
  });

  it('ignores non-table paragraphs, inline code spans, and word-adjacent brackets like arr[x]', () => {
    const blocks = [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Literal [ ] in prose', styles: {} }],
      },
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            {
              cells: [
                { type: 'tableCell', content: [{ type: 'text', text: '[ ]', styles: { code: true } }] },
                { type: 'tableCell', content: [{ type: 'text', text: 'arr[x]', styles: {} }] },
                {
                  type: 'tableCell',
                  content: [{ type: 'text', text: '[[Target Note]] [ ]', styles: {} }],
                },
              ],
            },
          ],
        },
      },
    ];

    const injected = injectWikilinksIntoBlocks(blocks);

    // Non-table paragraph remains plain text
    expect(injected[0].content).toEqual([
      { type: 'text', text: 'Literal [ ] in prose', styles: {} },
    ]);

    const tableBlock = injected[1] as {
      type: string;
      content: {
        type: string;
        rows: Array<{ cells: Array<{ type: string; content: unknown }> }>;
      };
    };
    const rowCells = tableBlock.content.rows[0].cells;
    // Inline code remains plain text
    expect(rowCells[0].content).toEqual([{ type: 'text', text: '[ ]', styles: { code: true } }]);
    // Word-adjacent arr[x] remains plain text
    expect(rowCells[1].content).toEqual([{ type: 'text', text: 'arr[x]', styles: {} }]);
    // Wikilink + checkbox coexist cleanly in the same cell
    expect(rowCells[2].content).toEqual([
      { type: 'wikilink', props: { target: 'Target Note', alias: '' } },
      { type: 'text', text: ' ', styles: {} },
      { type: 'checkbox', props: { checked: false } },
    ]);
  });
});

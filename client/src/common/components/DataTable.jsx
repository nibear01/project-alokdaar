/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Accessible scrollable data table wrapper (UX-37).
 *          Provides caption (visually hidden), scope="col" headers,
 *          and a subtle horizontal overflow cue on narrow viewports.
 */
import { cx } from './ui.jsx';






// ============================================================================
// TABLE FRAME USED BY EVERY LIST
// CODE SEGMENT 141 - a table on any page: <DataTable caption="..." headers={['Name', 'Date']}>, then your <tr> rows
//          inside. It scrolls sideways on a phone by itself.
// ============================================================================
export default function DataTable({ caption, headers = [], children, className, tableClassName }) {


  // What is shown on the screen: table.
  return (
    <div className={cx('relative rounded-2xl border border-line bg-surface', className)}>



      {/* CODE SEGMENT 142 - (table) Table. */}
      {/* Also copy from this page: tableClassName, caption, headers, children. */}
      <div className="overflow-x-auto">
        <table className={cx('w-full border-collapse text-left text-sm', tableClassName)}>
          {caption && <caption className="sr-only">{caption}</caption>}

          {headers.length > 0 && (
            <thead>
              <tr className="border-b border-line bg-cream/60 text-xs font-semibold text-muted">
                {headers.map((h, i) => (
                  <th
                    key={typeof h === 'object' ? (h.key || i) : `${h}-${i}`}
                    scope="col"
                    className={cx('whitespace-nowrap px-4 py-3', typeof h === 'object' && h.className)}
                  >
                    {typeof h === 'object' ? h.label : h}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody className="divide-y divide-line">{children}</tbody>
        </table>
      </div>
      {/* END OF COPY (table) */}
    </div>
  );
}

import { printRows } from './layout.js';
import './print.css';

// The paper form, drawn in HTML/CSS and printed with window.print() (CLAUDE.md rule 4: no pdf-lib or jsPDF,
// which can't shape Hindi). Values are BLOCK CAPITALS only; labels are English with small Hindi underneath,
// like real bank forms (decision G). Hidden on screen; only this is visible when printing.

function Boxes({ chars }) {
  return (
    <span className="pf-boxes">
      {chars.map((c, i) => (
        <span key={i} className="pf-box">
          {c}
        </span>
      ))}
    </span>
  );
}

function Cell({ cell }) {
  return (
    <div className={`pf-cell pf-cell--${cell.style} pf-cell--${cell.align}`}>
      <div className="pf-label">
        <span lang="en">{cell.label_en.toUpperCase()}</span>
        <span lang="hi">{cell.label_hi}</span>
      </div>
      {cell.style === 'boxes' && <Boxes chars={cell.boxes} />}
      {cell.style === 'date' && (
        <span className="pf-date">
          {cell.groups.map((group, i) => (
            <span key={i} className="pf-date__group">
              {i > 0 && <span className="pf-date__sep">/</span>}
              <Boxes chars={group} />
            </span>
          ))}
        </span>
      )}
      {cell.style === 'line' && <div className="pf-line">{cell.text || ' '}</div>}
      {cell.style === 'choice' && (
        <span className="pf-choices">
          {cell.options.map((option) => (
            <span key={option.label} className="pf-choice">
              <span className="pf-box">{option.ticked ? 'X' : ''}</span>
              <span className="pf-choice__label">{option.label}</span>
            </span>
          ))}
        </span>
      )}
      {cell.style === 'amount' && (
        <div className="pf-amount">
          <span className="pf-amount__sign">₹</span>
          <span className="pf-amount__value">{cell.text}</span>
        </div>
      )}
    </div>
  );
}

export default function PrintedForm({ form, values, startedAt }) {
  const rows = printRows(form, values, startedAt);
  return (
    <div className="print-sheet" aria-hidden="true">
      <article className="pf">
        <header className="pf-head">
          <div className="pf-bank">
            <span className="pf-bank__name">DEMO BANK</span>
            <span className="pf-bank__sub">Branch: ______________________</span>
          </div>
          <div className="pf-title">
            <span lang="en">{form.print.title_en}</span>
            <span lang="hi">{form.print.title_hi}</span>
          </div>
        </header>
        <p className="pf-instruction">
          PLEASE FILL IN BLOCK LETTERS ONLY · <span lang="hi">कृपया केवल बड़े अक्षरों में भरें</span>
        </p>

        {rows.map((row, i) => (
          <div key={i} className="pf-row">
            {row.map((cell) => (
              <Cell key={cell.id} cell={cell} />
            ))}
          </div>
        ))}

        <footer className="pf-foot">
          <div className="pf-sign">
            <div className="pf-sign__box" />
            <div className="pf-label">
              <span lang="en">{form.print.signature_en.toUpperCase()}</span>
              <span lang="hi">{form.print.signature_hi}</span>
            </div>
          </div>
          <div className="pf-bankuse">
            <div className="pf-bankuse__title">FOR BANK USE ONLY</div>
            <div>Token no. ____________</div>
            <div>Passed by ____________</div>
            <div>Cashier ______________</div>
          </div>
        </footer>
        <p className="pf-credit">
          Filled in by voice with Bol-Form. Demo Bank is not a real bank; this is a demonstration form with mock data.
        </p>
      </article>
    </div>
  );
}

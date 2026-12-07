import { printPages } from './layout.js';
import './print.css';

// The paper form, drawn in HTML/CSS and printed with window.print() (CLAUDE.md rule 4: no pdf-lib or jsPDF,
// which can't shape Hindi). Values are BLOCK CAPITALS only; labels are English with small Hindi underneath,
// like real bank forms (decision G). Hidden on screen; only this is visible when printing. One A4 sheet per
// page of the form (Re-KYC has two: the form and the CKYC consent).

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

function Label({ en, hi }) {
  if (!en && !hi) return null;
  return (
    <div className="pf-label">
      {en && <span lang="en">{en.toUpperCase()}</span>}
      {hi && <span lang="hi">{hi}</span>}
    </div>
  );
}

function Cell({ cell }) {
  if (cell.style === 'text') {
    return (
      <div className={`pf-cell pf-cell--text pf-text--${cell.size} pf-cell--${cell.align}`}>
        <p className="pf-text">{cell.text}</p>
        {cell.text_hi && <p className="pf-text-hi" lang="hi">{cell.text_hi}</p>}
      </div>
    );
  }
  return (
    <div className={`pf-cell pf-cell--${cell.style} pf-cell--${cell.align}`}>
      <Label en={cell.label_en} hi={cell.label_hi} />
      {cell.style === 'boxes' && (
        <span className="pf-boxrows">
          {cell.boxRows.map((chars, i) => (
            <Boxes key={i} chars={chars} />
          ))}
        </span>
      )}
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

function Page({ page }) {
  return (
    <article className={`pf${page.compact ? ' pf--compact' : ''}`}>
      <header className="pf-head">
        <div className="pf-bank">
          <span className="pf-bank__name">DEMO BANK</span>
          <span className="pf-bank__sub">Branch: ______________________</span>
        </div>
        <div className="pf-title">
          {page.annexure && <span className="pf-annexure">{page.annexure}</span>}
          <span lang="en">{page.title_en}</span>
          <span lang="hi">{page.title_hi}</span>
        </div>
      </header>
      {page.instruction !== false && (
        <p className="pf-instruction">
          PLEASE FILL IN BLOCK LETTERS ONLY · <span lang="hi">कृपया केवल बड़े अक्षरों में भरें</span>
        </p>
      )}

      {page.rows.map((row, i) => (
        <div key={i} className="pf-row">
          {row.map((cell, j) => (
            <Cell key={cell.id || j} cell={cell} />
          ))}
        </div>
      ))}

      <footer className="pf-foot">
        {page.signature_en && (
          <div className="pf-sign">
            <div className="pf-sign__box" />
            <Label en={page.signature_en} hi={page.signature_hi} />
          </div>
        )}
        {page.photo && (
          <div className="pf-photo">
            <span>PLEASE AFFIX RECENT PHOTO</span>
            <span lang="hi">हाल की फ़ोटो लगाएँ</span>
          </div>
        )}
        {page.bank_use !== false && (
          <div className="pf-bankuse">
            <div className="pf-bankuse__title">FOR BANK USE ONLY</div>
            {(page.bank_use_lines || ['Token no. ____________', 'Passed by ____________', 'Cashier ______________']).map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
      </footer>
      <p className="pf-credit">
        Filled in by voice with Bol-Form. Demo Bank is not a real bank; this is a demonstration form with mock data.
      </p>
    </article>
  );
}

export default function PrintedForm({ form, values, startedAt }) {
  const { pages } = printPages(form, values, startedAt);
  return (
    <div className="print-sheet" aria-hidden="true">
      {pages.map((page, i) => (
        <Page key={i} page={page} />
      ))}
    </div>
  );
}

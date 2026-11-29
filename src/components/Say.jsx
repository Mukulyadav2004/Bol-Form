// Bilingual text: the chosen language large, the other one smaller underneath (PROJECT_CONTEXT §8).
export default function Say({ text, lang = 'hi', as: Tag = 'p', className = '' }) {
  if (!text) return null;
  const [main, sub] = lang === 'en' ? ['en', 'hi'] : ['hi', 'en'];
  return (
    <Tag className={`say ${className}`}>
      <span lang={main} className="say__main">
        {text[main]}
      </span>
      {text[sub] && text[sub] !== text[main] && (
        <span lang={sub} className="say__sub">
          {text[sub]}
        </span>
      )}
    </Tag>
  );
}

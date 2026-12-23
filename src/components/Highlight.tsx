import React from 'react';

/** Menandai potongan teks yang cocok dengan kata pencarian. */
export const Highlight: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (tokens.length === 0) return <>{text}</>;
  const re = new RegExp(`(${tokens.join('|')})`, 'ig');
  return (
    <>
      {text.split(re).map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-sm bg-yellow-200 text-inherit">
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
};

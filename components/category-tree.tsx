'use client';

import { ChevronRight } from 'lucide-react';
import type { Catalog } from '@/lib/model';

type Categories = Catalog['categories'];

export function CategoryTree({ entries, onChoose, selected, parent, editor = false }: {
  entries: Categories; onChoose: (id: string) => void; selected?: string; parent?: string; editor?: boolean;
}) {
  return <ul className="category-tree">
    {entries.filter(entry => entry.parentId === parent).map(entry => {
      const hasChildren = entries.some(child => child.parentId === entry.id);
      const button = (name: string) => <button type="button" className="category-pick"
        aria-current={selected === entry.id ? 'true' : undefined} onClick={() => onChoose(entry.id)}>
        {name}{editor && !entry.active && <small>Hidden</small>}<ChevronRight size={14}/>
      </button>;
      return <li key={entry.id}>{hasChildren ? <details>
        <summary>{entry.name}</summary>
        {button(editor ? 'Edit ' + entry.name : 'Shop all ' + entry.name)}
        <CategoryTree entries={entries} onChoose={onChoose} selected={selected} parent={entry.id} editor={editor}/>
      </details> : button(entry.name)}</li>;
    })}
  </ul>;
}

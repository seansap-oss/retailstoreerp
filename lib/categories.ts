export const departments = [
  { id: 'women', name: 'Women' }, { id: 'men', name: 'Men' },
  { id: 'kids', name: 'Kids' }, { id: 'baby', name: 'Baby' },
] as const;
export type Department = typeof departments[number]['id'];
type Node = { id: string; parentId?: string; active: boolean; name: string; departments?: Department[] };

export function categoryTrail<T extends Node>(directory: readonly T[], id: string): T[] {
  const path: T[] = [];
  const visited = new Set<string>();
  let cursor: string | undefined = id;
  while (cursor) {
    const node = directory.find(entry => entry.id === cursor);
    if (!node || visited.has(cursor)) return [];
    visited.add(cursor);
    path.unshift(node);
    cursor = node.parentId;
  }
  return path;
}

export function categoryVisible(directory: readonly Node[], id: string, department?: Department) {
  const path = categoryTrail(directory, id);
  return path.length > 0 && path.every(entry => entry.active &&
    (!department || !entry.departments?.length || entry.departments.includes(department)));
}

export function categoryLabel(directory: readonly Node[], id: string) {
  return categoryTrail(directory, id).map(entry => entry.name).join(' / ');
}

export function sizeOrder(left: string, right: string) {
  const standard = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
  const a = standard.indexOf(left), b = standard.indexOf(right);
  if (a >= 0 && b >= 0) return a - b;
  return left.localeCompare(right, 'en', { numeric: true });
}

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { sampleTickers, storeBrands } from '../lib/brand-data';
import { orderedBrands, tickerColors } from '../lib/presentation';

test('the carousel starts with the five featured brands and continues A–Z with unique entries', () => {
  const {alphabetical,featured,rail} = orderedBrands(storeBrands);
  assert.equal(rail.length,39);
  assert.deepEqual(featured.map(brand=>brand.id),['levis','nike','crocs','louis-philippe','allen-solly']);
  assert.deepEqual(rail.slice(5),alphabetical.filter(brand=>!brand.featured));
  assert.equal(new Set(rail.map(brand=>brand.name)).size,rail.length);
  for (const brand of rail) if (brand.logo) assert.equal(existsSync(`public${brand.logo}`),true,brand.name);
});
test('the ticker maintains legibility on light and dark colors and labels promotions as samples', () => {
  assert.equal(tickerColors('#000000').color,'#ffffff');
  assert.equal(tickerColors('#ffffff').color,'#000000');
  assert.equal(tickerColors('red').backgroundColor,'#D9FA40');
  assert.equal(sampleTickers.length,10);
  assert.ok(sampleTickers.every(ticker=>ticker.sample));
});

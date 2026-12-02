// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../nutrition.js';
import { FOODS } from '../foods.js';

const names = (r) => r.items.map((i) => `${i.foodId}:${i.qty}${i.unit}`);

test('breakfast example parses into eggs, banana, coffee with milk', () => {
  const r = N.parseMeal('For breakfast, I had two boiled eggs, one banana, and a cup of coffee with milk.');
  assert.equal(r.meal, 'breakfast');
  assert.deepEqual(names(r), ['egg:2piece', 'banana:1piece', 'coffeemilk:1cup']);
  const t = N.totals(r.items);
  assert.ok(t.n[0] > 310 && t.n[0] < 350, `kcal ${t.n[0]}`); // 2 eggs 155 + banana 105 + coffee with milk 72
});

test('lunch example with a vague amount asks a question', () => {
  const r = N.parseMeal('For lunch, I had one bowl of rice, half a cup of dal, paneer curry, and some yogurt.');
  assert.equal(r.meal, 'lunch');
  assert.deepEqual(names(r), ['rice:1bowl', 'dal:0.5cup', 'paneercurry:1bowl', 'yogurt:1cup']);
  assert.equal(r.questions.length, 2); // paneer curry amount, "some" yogurt
});

test('corrections: change amount, remove, add', () => {
  let items = N.parseMeal('one bowl of rice, a cup of coffee with milk').items;
  let r = N.applyCorrection(items, 'Actually, it was two cups of rice, not one.');
  assert.equal(r.items.find((i) => i.foodId === 'rice').qty, 2);
  assert.equal(r.items.find((i) => i.foodId === 'rice').unit, 'cup');
  r = N.applyCorrection(r.items, 'Remove the coffee.');
  assert.ok(!r.items.some((i) => i.foodId === 'coffeemilk'));
  r = N.applyCorrection(r.items, 'Add one tablespoon of olive oil.');
  const oil = r.items.find((i) => i.foodId === 'oliveoil');
  assert.ok(oil && oil.unit === 'tbsp' && Math.round(oil.n[0]) === 119);
});

test('grams, fractions, water and unknown foods', () => {
  const r = N.parseMeal('200g grilled chicken breast, 1 1/2 cups brown rice, 2 glasses of water and a bowl of zorblax');
  assert.deepEqual(names(r), ['chickenbreast:200g', 'brownrice:1.5cup']);
  assert.equal(r.waterMl, 500);
  assert.ok(r.unknown[0].includes('zorblax'));
  assert.equal(Math.round(r.items[0].n[1]), 62);
});

test('targets are sane, floored, and respect overrides', () => {
  const t = N.computeTargets({ sex: 'male', age: 35, heightCm: 178, weightKg: 80, activity: 'moderate', goal: 'muscle' });
  assert.ok(t.kcal > 2700 && t.kcal < 3100, `kcal ${t.kcal}`);
  assert.equal(t.p, 144);
  const small = N.computeTargets({ sex: 'female', age: 60, heightCm: 150, weightKg: 45, activity: 'sedentary', goal: 'fatloss' });
  assert.ok(small.kcal >= 1200, 'never below the safety floor');
  const custom = N.computeTargets({ sex: 'male', age: 35, heightCm: 178, weightKg: 80, activity: 'moderate', goal: 'maintain', custom: { kcal: 2200, p: 150 } });
  assert.equal(custom.kcal, 2200); assert.equal(custom.p, 150);
});

test('gap analysis explains the gaps and suggests realistic foods within the diet', () => {
  const targets = N.computeTargets({ sex: 'male', age: 35, heightCm: 178, weightKg: 80, activity: 'moderate', goal: 'maintain' });
  const items = N.parseMeal('2 rotis, a bowl of dal, a bowl of rice, a cup of chai').items;
  const a = N.analyzeDay(N.totals(items), targets, { hour: 19, profile: { diet: 'vegetarian', allergies: ['peanuts'] }, trainedToday: true });
  assert.match(a.message, /calories left/);
  assert.match(a.message, /protein target/);
  assert.equal(a.suggestions.length, 3);
  for (const s of a.suggestions) {
    const f = FOODS.find((x) => x.id === s.foodId);
    assert.ok(!f.t.includes('meat') && !f.t.includes('fish') && !f.t.includes('egg') && !f.t.includes('peanuts'), s.name);
  }
});

test('missing micronutrient data is not treated as zero', () => {
  const t = N.totals(N.parseMeal('a samosa').items);
  assert.equal(t.m.ca, undefined);
  assert.equal(t.cover.ca, undefined);
});

test('Open Food Facts product converts per 100 g with sodium in mg', () => {
  const f = N.offToFood({ code: '1', product_name: 'Bar', brands: 'Acme', serving_quantity: 40, nutriments: { 'energy-kcal_100g': 400, proteins_100g: 20, carbohydrates_100g: 50, fat_100g: 12, sodium_100g: 0.3 } });
  assert.equal(f.n[7], 300); assert.equal(f.u.serving, 40); assert.equal(f.n[4], null);
});

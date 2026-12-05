import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.env.DEMO_URL || 'http://localhost:5173';
const remote=!['localhost','127.0.0.1'].includes(new URL(url).hostname);
if(remote && (new URL(url).protocol!=='https:' || url!==process.env.STAGING_FRONTEND_ORIGIN || !process.env.STAGING_API_URL?.startsWith('https://'))) throw Error('Specify the authorized staging frontend and API');

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
const pageErrors = [];
async function login(page, account) {
  await page.goto(url + '/login');
  await page.getByPlaceholder('Email').fill(account + '@demo.test');
  await page.getByPlaceholder('Password').fill('CivicDemo123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/(my-issues|queue|dashboard)$/);
}
async function session(account) {
  const context = await browser.newContext({
    geolocation: { latitude: 21.1458, longitude: 79.0882 },
    permissions: ['geolocation'],
  });
  if(remote) await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.pathname.startsWith('/api/') && u.origin!==new URL(process.env.STAGING_API_URL).origin) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await login(page, account);
  return page;
}
async function counts(admin, confirmed, reopened, awaiting) {
  for (const [title, value] of [
    ['Confirmed', confirmed],
    ['Reopened', reopened],
    ['Awaiting feedback', awaiting],
  ]) {
    const card = admin.getByText(title, { exact: true }).locator('..');
    await card.getByText(String(value), { exact: true }).waitFor();
  }
}
async function makePhoto(page, lit) {
  const base64 = await page.evaluate((on) => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const c = canvas.getContext('2d');
    c.fillStyle = '#334155';
    c.fillRect(0, 0, 160, 120);
    c.fillStyle = '#cbd5e1';
    c.fillRect(75, 32, 4, 80);
    c.fillRect(75, 32, 27, 4);
    c.fillStyle = on ? '#fde68a' : '#475569';
    c.beginPath();
    c.arc(101, 40, 8, 0, 2 * Math.PI);
    c.fill();
    return canvas.toDataURL('image/png').split(',')[1];
  }, lit);
  return { name: 'synthetic-lamp.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}
async function report(page, description, photo) {
  await page.getByRole('link', { name: 'Report issue' }).click();
  const choices = page.getByRole('combobox');
  await choices.nth(0).selectOption({ label: 'Streetlight' });
  await choices.nth(1).selectOption({ label: 'Ward A' });
  await page.getByPlaceholder('Describe the problem').fill(description);
  if (photo) await page.locator('input[type=file]').setInputFiles(photo);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await page.getByText(/Pin: 21\.14580/).waitFor();
  await page.getByRole('button', { name: 'Submit report' }).click();
}
async function openCase(page, text) {
  await page.goto(url + '/my-issues');
  await page.getByRole('button').filter({ hasText: text }).click();
  const panel = page.getByRole('region', { name: /Case history/ });
  await panel.waitFor();
  return panel;
}
async function finishWork(page, description, photo) {
  await page.goto(url + '/queue');
  const row = page.getByRole('row').filter({ hasText: description });
  await row.getByRole('button', { name: 'Start' }).click();
  await row
    .getByLabel('Public repair note')
    .fill(photo ? 'Replaced and tested the lamp assembly' : 'Checked the fixture and restored power');
  if (photo) await row.locator('input[type=file]').setInputFiles(photo);
  else {
    await row.getByLabel('Use text-only evidence').check();
    await row.getByLabel('Why is a photo unavailable?').fill('Camera unavailable on shift');
  }
  await row.getByRole('button', { name: 'Record repair' }).click();
  await row.waitFor({ state: 'detached' });
}
try {
  const admin = await session('admin');
  await admin.getByText('Synthetic demonstration data').waitFor();
  await counts(admin, 1, 1, 1);
  await admin.getByText(/#1 repaired .*#2 reported/).waitFor();
  console.log('Seed reconciles: 1 confirmed, 1 reopened, 1 awaiting; historical case #1 precedes case #2.');
  const owner = await session('asha'),
    neighbor = await session('ravi'),
    officer = await session('officer');
  const before = await makePhoto(owner, false),
    after = await makePhoto(owner, true);
  const description = 'Crossing lamp beside the east bench';
  await report(owner, description, before);
  await owner.getByText(/Issue #\d+ reported/).waitFor();
  await report(neighbor, 'The east bench lamp is dark');
  await neighbor.getByText(description, { exact: true }).waitFor();
  await neighbor.getByRole('button', { name: 'Same problem' }).click();
  await neighbor.getByText(/follow this case under My issues/).waitFor();
  await neighbor.getByRole('button', { name: 'Logout' }).click();
  await login(neighbor, 'ravi');
  const beforeResponse = neighbor.waitForResponse(r=>r.url().includes('/photos/before/') && r.status()===200);
  let detail = await openCase(neighbor, description);
  const evidence=(await beforeResponse).url();
  const observer=await session('observer');
  const denied=await observer.evaluate(async address=>{
    const r=await fetch(address,{headers:{Authorization:'Bearer '+localStorage.getItem('token')}});
    return r.status;
  },evidence);
  assert.equal(denied,403);
  await owner.getByRole('button',{name:'Logout'}).click();
  await login(owner,'asha');
  await openCase(owner,description);
  await detail.getByRole('img', { name: 'Before repair' }).waitFor();
  console.log('Second resident joined the case and retrieved the before photo after signing back in.');
  await report(neighbor, 'Separate lamp beside the west bench');
  await neighbor.getByRole('button', { name: 'Different problem here' }).click();
  await neighbor.getByText(/Issue #\d+ reported/).waitFor();
  await finishWork(officer, description, after);
  detail = await openCase(neighbor, description);
  await detail.getByRole('img', { name: 'After repair' }).waitFor();
  assert.equal(await detail.getByRole('button', { name: 'Fixed' }).count(), 0);
  detail = await openCase(owner, description);
  await detail.getByLabel('What is still broken?').fill('Lamp flickers again after sunset');
  await detail.getByRole('button', { name: 'Still broken' }).click();
  await detail.getByRole('heading', { name: 'Repair 1 · reopened' }).waitFor();
  await finishWork(officer, description);
  detail = await openCase(owner, description);
  await detail.getByRole('button', { name: 'Fixed' }).click();
  await detail.getByRole('heading', { name: 'Repair 2 · confirmed' }).waitFor();
  await neighbor.getByRole('button',{name:'Refresh'}).click();
  detail = neighbor.getByRole('region',{name:/Case history/});
  await detail.getByRole('heading', { name: 'Repair 1 · reopened' }).waitFor();
  await detail.getByRole('heading', { name: 'Repair 2 · confirmed' }).waitFor();
  console.log(
    'Separate nearby lamp preserved. Both residents saw both repair attempts and the reporter confirmed the second repair.',
  );
  await admin.getByRole('link', { name: 'All open issues' }).click();
  await admin.getByLabel('Routing reason').fill('No local streetlight officer available');
  await admin.getByRole('button', { name: 'Assign case' }).click();
  await admin.getByText('Unassigned cases (0)').waitFor();
  const senior = await session('senior');
  await finishWork(senior, 'Clinic entrance lamp has no crew');
  await admin.getByRole('link', { name: 'Dashboard' }).click();
  await counts(admin, 2, 2, 2);
  await admin.getByText(new RegExp(description + '.*1 supporting')).waitFor();
  assert.deepEqual(pageErrors, []);
  console.log(
    'Staffing gap dispatched, started and resolved. Dashboard reconciles: 2 confirmed, 2 reopened, 2 awaiting. No page errors.',
  );
} finally {
  await browser.close();
}

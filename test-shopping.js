const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: false, slowMo: 500 });
  const page = await browser.newPage();

  const filePath = 'file:///' + path.resolve(__dirname, 'shopping-list.html').replace(/\\/g, '/');
  console.log('파일 열기:', filePath);
  await page.goto(filePath);
  await page.waitForLoadState('domcontentloaded');

  // localStorage 초기화 (깨끗한 상태에서 시작)
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState('domcontentloaded');

  let passed = 0;
  let failed = 0;

  async function assert(label, fn) {
    try {
      await fn();
      console.log(`  PASS  ${label}`);
      passed++;
    } catch (e) {
      console.error(`  FAIL  ${label}: ${e.message}`);
      failed++;
    }
  }

  // ─── 1. 빈 상태 확인 ───────────────────────────────────────────
  console.log('\n[1] 초기 상태 확인');
  await assert('empty 메시지가 보인다', async () => {
    const empty = await page.$('#empty');
    const visible = await empty.isVisible();
    if (!visible) throw new Error('empty 메시지가 보이지 않음');
  });
  await assert('리스트 아이템이 0개다', async () => {
    const count = await page.$$eval('#list li', els => els.length);
    if (count !== 0) throw new Error(`아이템 수: ${count}`);
  });

  // ─── 2. 아이템 추가 ────────────────────────────────────────────
  console.log('\n[2] 아이템 추가 기능');
  const items = ['사과', '바나나', '우유'];
  for (const item of items) {
    await page.fill('#itemInput', item);
    await page.click('.btn-add');
    await page.waitForTimeout(200);
  }
  await assert(`3개 아이템이 추가됐다`, async () => {
    const count = await page.$$eval('#list li', els => els.length);
    if (count !== 3) throw new Error(`아이템 수: ${count}`);
  });
  await assert('마지막 입력값이 지워진다', async () => {
    const val = await page.inputValue('#itemInput');
    if (val !== '') throw new Error(`입력값 남음: ${val}`);
  });

  // ─── 3. Enter 키로 추가 ────────────────────────────────────────
  console.log('\n[3] Enter 키 추가');
  await page.fill('#itemInput', '달걀');
  await page.press('#itemInput', 'Enter');
  await page.waitForTimeout(200);
  await assert('Enter 키로 4번째 아이템 추가됨', async () => {
    const count = await page.$$eval('#list li', els => els.length);
    if (count !== 4) throw new Error(`아이템 수: ${count}`);
  });

  // ─── 4. 공백 입력 무시 ─────────────────────────────────────────
  console.log('\n[4] 빈 입력 무시');
  await page.fill('#itemInput', '   ');
  await page.click('.btn-add');
  await page.waitForTimeout(200);
  await assert('공백 입력 시 아이템이 추가되지 않는다', async () => {
    const count = await page.$$eval('#list li', els => els.length);
    if (count !== 4) throw new Error(`아이템 수: ${count}`);
  });

  // ─── 5. 체크 기능 ──────────────────────────────────────────────
  console.log('\n[5] 체크(완료) 기능');
  await page.click('#list li:first-child input[type="checkbox"]');
  await page.waitForTimeout(200);
  await assert('첫 번째 아이템이 checked 상태가 된다', async () => {
    const isChecked = await page.isChecked('#list li:first-child input[type="checkbox"]');
    if (!isChecked) throw new Error('체크되지 않음');
  });
  await assert('첫 번째 li에 .checked 클래스가 붙는다', async () => {
    const hasClass = await page.$eval('#list li:first-child', el => el.classList.contains('checked'));
    if (!hasClass) throw new Error('.checked 클래스 없음');
  });
  await assert('진행률 바 너비가 0이 아니다', async () => {
    const width = await page.$eval('#progressFill', el => el.style.width);
    if (width === '0%') throw new Error('진행률 바가 0%');
  });

  // ─── 6. 체크 해제 ──────────────────────────────────────────────
  console.log('\n[6] 체크 해제');
  await page.click('#list li:first-child input[type="checkbox"]');
  await page.waitForTimeout(200);
  await assert('체크가 해제된다', async () => {
    const isChecked = await page.isChecked('#list li:first-child input[type="checkbox"]');
    if (isChecked) throw new Error('체크 해제 안됨');
  });

  // ─── 7. 개별 삭제 ──────────────────────────────────────────────
  console.log('\n[7] 개별 삭제');
  const beforeCount = await page.$$eval('#list li', els => els.length);
  await page.click('#list li:first-child .btn-delete');
  await page.waitForTimeout(200);
  await assert('삭제 후 아이템이 1개 줄어든다', async () => {
    const afterCount = await page.$$eval('#list li', els => els.length);
    if (afterCount !== beforeCount - 1) throw new Error(`${beforeCount} → ${afterCount}`);
  });

  // ─── 8. 완료 항목 일괄 삭제 ────────────────────────────────────
  console.log('\n[8] 완료 항목 일괄 삭제');
  await page.click('#list li:nth-child(1) input[type="checkbox"]');
  await page.waitForTimeout(100);
  await page.click('#list li:nth-child(2) input[type="checkbox"]');
  await page.waitForTimeout(200);
  await page.click('.btn-clear');
  await page.waitForTimeout(200);
  await assert('완료 항목 일괄 삭제 후 미완료 항목만 남는다', async () => {
    const remaining = await page.$$eval('#list li', els => els.length);
    const checked   = await page.$$eval('#list li.checked', els => els.length);
    if (checked !== 0) throw new Error(`여전히 ${checked}개 checked 항목 남음`);
    console.log(`    남은 미완료 항목: ${remaining}개`);
  });

  // ─── 9. localStorage 영속성 ────────────────────────────────────
  console.log('\n[9] localStorage 영속성');
  const countBefore = await page.$$eval('#list li', els => els.length);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await assert('페이지 새로고침 후 데이터가 유지된다', async () => {
    const countAfter = await page.$$eval('#list li', els => els.length);
    if (countAfter !== countBefore) throw new Error(`새로고침 전 ${countBefore}개 → 후 ${countAfter}개`);
  });

  // ─── 결과 요약 ─────────────────────────────────────────────────
  console.log('\n══════════════════════════════');
  console.log(`결과: ${passed} passed / ${failed} failed`);
  console.log('══════════════════════════════\n');

  await page.waitForTimeout(2000);
  await browser.close();
  process.exit(failed > 0 ? 1 : 0);
})();
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { createServer } = require("node:http");
const { join } = require("node:path");
const { after, before, test } = require("node:test");
const playwright = require("playwright");

const assets = {
  "/travel-fit/": ["index.html", "text/html"],
  "/travel-fit/diagnosis.html": ["diagnosis.html", "text/html"],
  "/travel-fit/data/destinations.json": ["data/destinations.json", "application/json"],
  "/travel-fit/js/scoring.js": ["js/scoring.js", "text/javascript"]
};
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  const asset = assets[path];
  if (!asset) {
    response.writeHead(404).end();
    return;
  }

  const [file, type] = asset;
  try {
    const contents = await readFile(join(__dirname, "..", file));
    response.writeHead(200, { "Content-Type": type + "; charset=utf-8" }).end(contents);
  } catch {
    response.writeHead(500).end();
  }
});

let browser;
let baseUrl;
const engine = process.env.TRAVEL_FIT_BROWSER || "chromium";
const dataRoute = "**/data/destinations.json";
const expectedResult = "ポルトガルの予算相性：77点";

before(async () => {
  browser = await playwright[engine].launch({
    executablePath: process.env.TRAVEL_FIT_BROWSER_EXECUTABLE,
    timeout: 15000
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = "http://127.0.0.1:" + server.address().port + "/travel-fit/";
});

after(async () => {
  if (browser) await browser.close();
  if (server.listening) await new Promise(resolve => server.close(resolve));
});

async function withPage(run, width = 390) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(5000);
  try {
    await run(page);
  } finally {
    await page.close();
  }
}

async function answerQuestions(page) {
  await page.goto(baseUrl);
  await page.getByRole("link", { name: "旅行先を診断する →" }).click();
  const next = page.locator("#nextButton");
  await next.click();
  for (let question = 1; question <= 15; question++) {
    assert.equal(await page.locator("#progressText").innerText(), "Q" + question + " / 15");
    const choice = { 3: 1, 4: 2, 8: 1, 15: 9 }[question] || 0;
    await page.locator(".option").nth(choice).click();
    if (question === 2) {
      await page.locator("#backButton").click();
      assert.match(await page.locator(".option.selected").innerText(), /東京/);
      await next.click();
      assert.equal(await page.locator(".option.selected").innerText(), "1月");
    }
    if (question < 15) await next.click();
  }
}

async function expectResult(page) {
  const result = page.waitForEvent("dialog").then(async dialog => {
    const message = dialog.message();
    await dialog.accept();
    return message;
  });
  await page.locator("#nextButton").click();
  assert.equal(await result, expectedResult);
}

async function assertFinalAnswerRetained(page) {
  assert.equal(await page.locator("#progressText").innerText(), "Q15 / 15");
  assert.equal(await page.locator(".option.selected").innerText(), "特になし");
}

for (const width of [390, 1280]) {
  test("normal flow and answer storage at " + width + "px", () => withPage(async page => {
    await answerQuestions(page);
    await expectResult(page);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("travelFitAnswers")));
    assert.equal(Object.keys(saved).length, 15);
    assert.equal(saved.budget, "20to30");
    assert.equal(saved.days, "6");
    assert.equal(saved.climate, "cool");
    assert.equal(saved.avoid, "none");
    assert.equal(await page.locator("#resultStatus").isHidden(), true);
  }, width));
}

test("result works without Object.hasOwn and inert", () => withPage(async page => {
  await page.addInitScript(() => {
    delete Object.hasOwn;
    delete HTMLElement.prototype.inert;
  });
  await answerQuestions(page);
  await expectResult(page);
}));

test("a failed scoring module leaves questions usable and can be retried", () => withPage(async page => {
  const moduleRoute = "**/js/scoring.js*";
  await page.route(moduleRoute, route => route.fulfill({ status: 404 }));
  await answerQuestions(page);
  await page.locator("#nextButton").click();
  await page.getByText(/回答を保持したまま再試行できます/).waitFor();
  await assertFinalAnswerRetained(page);
  await page.unroute(moduleRoute);
  await expectResult(page);
}));

test("incomplete scoring data displays an error and can be retried", () => withPage(async page => {
  const destinations = JSON.parse(await readFile(join(__dirname, "../data/destinations.json"), "utf8"));
  const portugal = destinations.find(destination => destination.id === "portugal");
  assert.ok(portugal, "Missing Portugal fixture");
  delete portugal.scoring.climate;
  await page.route(dataRoute, route => route.fulfill({ json: [portugal] }));
  await answerQuestions(page);
  await page.locator("#nextButton").click();
  await page.getByText(/回答を保持したまま再試行できます/).waitFor();
  await assertFinalAnswerRetained(page);
  await page.unroute(dataRoute);
  await expectResult(page);
}));

test("slow data shows loading, times out and allows retry with answers retained", () => withPage(async page => {
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  await page.route(dataRoute, async route => {
    await blocked;
    await route.continue().catch(() => {});
  });

  try {
    await answerQuestions(page);
    const next = page.locator("#nextButton");
    await next.click();
    await page.getByText("診断結果を読み込んでいます…").waitFor();
    assert.equal(await next.isDisabled(), true);
    assert.equal(await page.locator(".option.selected").isDisabled(), true);
    await page.getByText(/タイムアウトしました/).waitFor({ timeout: 14000 });
    await assertFinalAnswerRetained(page);
    assert.equal(await next.isEnabled(), true);
  } finally {
    release();
    await page.unroute(dataRoute);
  }
  await expectResult(page);
}));

test("denied storage warns the user but permits completion", () => withPage(async page => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Storage blocked", "SecurityError");
    };
  });
  await answerQuestions(page);
  await page.getByText(/このブラウザでは回答を保存できませんでした/).waitFor();
  await expectResult(page);
  assert.equal(await page.evaluate(() => localStorage.getItem("travelFitAnswers")), null);
}));

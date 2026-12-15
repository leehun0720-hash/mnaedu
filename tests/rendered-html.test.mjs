import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${path}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

async function renderHtml(path) {
  const response = await render(path);
  assert.equal(response.status, 200, `${path} should render`);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  return response.text();
}

test("server-renders the brand page at /", async () => {
  const html = await renderHtml("/");
  assert.match(html, /FRONTIER/i);
  assert.match(html, /주요 업무/);
  assert.match(html, /실무 문제/);
  assert.match(html, /업무정보실/);
  // 아카데미는 이름부터 사라졌다 — 회장이 "이건 학원"이라고 물린 지점이다
  assert.doesNotMatch(html, /아카데미/);
  assert.doesNotMatch(html, /href="\/academy/);
});

test("the five business areas each have a page", async () => {
  const html = await renderHtml("/");
  assert.match(html, /주요 업무/);
  assert.match(html, /운영원칙/);
  assert.match(html, /직원채용/);
  assert.match(html, /href="\/business\/family-office"/);
  assert.match(html, /href="\/business\/investor-club"/);
});

test("business detail pages carry their curriculum", async () => {
  const html = await renderHtml("/business/brokerage");
  assert.match(html, /M&(amp;)?A 중개/);
  assert.match(html, /업무 커리큘럼/);
  assert.match(html, /MASTER TIP/);
});

test("the offline-only areas publish their intro but flag the web boundary", async () => {
  const html = await renderHtml("/business/investor-club");
  assert.match(html, /투자가 클럽/);
  assert.match(html, /웹 안내 범위/);
  // 공개 목차는 순화된 표현을 쓰고 원문 표현은 웹에 내보내지 않는다 (8장)
  assert.doesNotMatch(html, /은닉 기법/);
  assert.doesNotMatch(html, /택스 헤이븐/);
});

test("첫 화면은 새 소식만 세우고, 자료·문제 본문은 업무 화면으로 넘긴다", async () => {
  // 회장 지시 1·1-1 — 첫 화면에서 실무문제·자료실 섹션을 걷어내고
  // 업무영역 바로 아래에 새로 올라온 것만 알리는 게시판을 둔다
  const html = await renderHtml("/");
  assert.match(html, /새로 올라온 자료와 문제/);
  assert.match(html, /id="updates"/);
  assert.doesNotMatch(html, /id="questions"/);
  assert.doesNotMatch(html, /id="library"/);
  // 폐지된 것들이 문구로도 남아 있지 않다.
  // 「채점」은 옛 퀴즈 아카데미가 점수를 매기던 말이다. 채용시험 답안을 회장이
  // 읽고 매기는 일은 /careers 와 관리자 화면에서만 그 말을 쓴다 — 첫 화면에
  // 되살아나면 폐지한 등급 체계가 돌아온 것처럼 읽힌다.
  for (const gone of [/레벨/, /포인트/, /유료회원/, /무료회원/, /승급/, /채점/]) {
    assert.doesNotMatch(html, gone, `${gone} should be gone from the page`);
  }
});

test("업무 화면이 그 분야의 업무자료와 평가문제를 싣는다", async () => {
  // 회장 지시 1·9 — 자료와 문제는 각 주요업무 화면에 붙는다
  const html = await renderHtml("/business/brokerage");
  assert.match(html, /M&(amp;)?A 중개 업무자료/);
  assert.match(html, /M&(amp;)?A 중개 평가문제/);
  // 지시 9 — '평가시험'이라는 옛 이름은 남지 않는다
  assert.doesNotMatch(html, /평가시험/);
  // 지시 10 — 공개 원칙 문구가 그대로 선다
  assert.match(html, /무료로 공개하는 것을 원칙으로 하며/);
  // 정답·해설은 어떤 경우에도 공개 화면에 실리지 않는다
  for (const leak of [/"answer":/, /"intent":/, /"explanation":/]) {
    assert.doesNotMatch(html, leak, `${leak} must never reach the public page`);
  }
});

test("시크릿 오피스도 자료실과 문제은행을 갖는다", async () => {
  // 2026-09-15 회장 지시 — 두 오피스 모두에서 출제하고 자료를 운용하신다.
  // 가입 안내(지시 14·15)는 그대로 서고, 무엇을 세울지는 '발행'이 정한다.
  for (const [slug, label, needle] of [
    ["family-office", "패밀리오피스", /패밀리오피스 운영전문가 모임은 온-라인 상에 공개하지 않는 것을 원칙으로/],
    ["investor-club", "투자가 클럽", /투자가 클럽 운영전문가의 오프-라인 모임은 온-라인 상에 공개하지 않는 것을 원칙으로/],
  ]) {
    const html = await renderHtml(`/business/${slug}`);
    assert.match(html, needle);
    assert.match(html, new RegExp(`${label} 업무자료`), `${slug}에 업무자료 칸이 서야 한다`);
    assert.match(html, new RegExp(`${label} 평가문제`), `${slug}에 평가문제 칸이 서야 한다`);
    // 정답·해설은 어느 분야에서도 공개 화면에 실리지 않는다 — 이것만은 그대로다
    for (const leak of [/"answer":/, /"explanation":/, /"intent":/]) {
      assert.doesNotMatch(html, leak, `${slug}: ${leak} must never reach the public page`);
    }
  }
});

test("the privacy policy page renders and is linked where data is collected", async () => {
  const html = await renderHtml("/privacy");
  assert.match(html, /개인정보처리방침/);
  assert.match(html, /수집하는 개인정보 항목/);
  // 양식이 있는 두 화면에서 방침으로 이어진다 (보고서 8장)
  const home = await renderHtml("/");
  assert.match(home, /href="\/privacy"/);
});

test("the join and login screens render without Supabase configured", async () => {
  // 키가 없어도 화면이 죽지 않고 안내로 물러나야 한다 (DB 없이도 사이트가
  // 도는 기존 원칙과 같다)
  for (const path of ["/join", "/login"]) {
    const html = await renderHtml(path);
    assert.match(html, /회원가입|로그인/, `${path} should render`);
  }
});

test("member screens are kept out of search", async () => {
  for (const path of ["/join", "/login"]) {
    const html = await renderHtml(path);
    assert.match(html, /noindex/, `${path} should be noindex`);
  }
});

test("the page carries the right-hand rail", async () => {
  const html = await renderHtml("/");
  assert.match(html, /site-rail/);
});

test("주요업무 카드마다 「자료 및 시험문제」로 곧장 가는 단추가 있다", async () => {
  // 회장 지시(2026-12-15): 화살표 대신 「자료 및 시험문제」 — 독자가 쉽게 찾게
  const html = await renderHtml("/");
  for (const slug of ["brokerage", "dispute", "financing", "family-office", "investor-club"]) {
    assert.match(
      html,
      new RegExp(`href="/business/${slug}#library"[^>]*>자료 및 시험문제`),
      `${slug} 카드에 「자료 및 시험문제」 단추가 없다`
    );
  }
});

test("주요업무 화면에서 그 자리에서 상담을 신청한다", async () => {
  // 회장 지적(2026-10-08): 문제를 읽다 상담 신청을 하면 첫 화면으로 빠져나갔다
  const html = await renderHtml("/business/brokerage");
  assert.match(html, /id="cf-message"/, "주요업무 화면에 상담 양식이 없다");
  assert.match(html, /<option value="M&amp;A 중개" selected="">/, "그 화면의 분야가 미리 골라져 있지 않다");
});

test("오른쪽 바의 링크는 어느 화면에서나 실제로 있는 자리로 간다", async () => {
  // 회장 지적(2026-10-02): "아직 연결 링크가 없습니다". 실무문제 · 업무정보실이
  // 같은 화면 안의 #questions · #library 를 가리켰는데, 그 자리는 주요업무
  // 화면에만 있었다 — 첫 화면 · Q&A · 채용 화면에서는 눌러도 아무 일이 없었다.
  const cache = new Map();
  const page = async (path) => {
    if (!cache.has(path)) cache.set(path, await renderHtml(path));
    return cache.get(path);
  };
  for (const path of ["/", "/qna", "/careers", "/insights", "/business/brokerage"]) {
    const html = await page(path);
    const rail = html.slice(html.indexOf('class="site-rail"'), html.indexOf("</nav>", html.indexOf('class="site-rail"')));
    const hrefs = [...rail.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => h.includes("#"));
    assert.equal(hrefs.length, 3, `${path} 오른쪽 바에서 자리 링크 셋을 찾지 못했다`);
    for (const href of hrefs) {
      const [target = "", id] = href.split("#");
      const html2 = await page(target || path);
      assert.match(html2, new RegExp(`id="${id}"`), `${path} 의 ${href} 가 가리키는 자리가 없다`);
    }
  }
});

test("answers, intent and explanations never reach the public HTML", async () => {
  // 불변 원칙 (보고서 4.3 · 8장): 정답·출제 의도·해설은 공개 데이터에서
  // 원천 배제된다. 서버 컴포넌트가 행 전체를 클라이언트 컴포넌트에 넘기면
  // 렌더하지 않아도 HTML 페이로드에 실려 나가므로 여기서 잡는다.
  for (const path of ["/"]) {
    const html = await renderHtml(path);
    assert.doesNotMatch(html, /"answer"\s*:/, `${path} must not carry answers`);
    assert.doesNotMatch(html, /"intent"\s*:/, `${path} must not carry authoring intent`);
    assert.doesNotMatch(html, /"explanation"\s*:/, `${path} must not carry explanations`);
  }
});

test("copy protection is mounted on the public faces", async () => {
  for (const path of ["/"]) {
    const html = await renderHtml(path);
    assert.match(html, /copy-guard|copyGuard|CopyGuard/i, `${path} should carry the copy guard`);
  }
});

test("the theme picker is offered on public faces but not on admin", async () => {
  for (const path of ["/"]) {
    const html = await renderHtml(path);
    assert.match(html, /theme-toggle/, `${path} should offer the theme picker`);
    // 세 테마가 모두 선택지로 있어야 한다
    assert.match(html, /엠버/);
    assert.match(html, /감청/);
    assert.match(html, /세피아/);
  }
  const admin = await renderHtml("/admin");
  assert.doesNotMatch(admin, /theme-toggle/, "admin must not carry the theme picker");
});

test("the five areas are presented under the two offices", async () => {
  // 상단 분류: M&A 오피스(중개·분쟁·자금조달) / 시크릿 오피스(패밀리·클럽)
  for (const path of ["/"]) {
    const html = await renderHtml(path);
    assert.match(html, /M&(amp;)?A 오피스/, `${path} should show the M&A office`);
    assert.match(html, /시크릿 오피스/, `${path} should show the secret office`);
  }
  // 상세 페이지에는 소속 오피스 배지가 붙는다
  const secret = await renderHtml("/business/family-office");
  assert.match(secret, /시크릿 오피스/);
  const mna = await renderHtml("/business/brokerage");
  assert.match(mna, /M&(amp;)?A 오피스/);
});

test("업무 화면에 단계 고르기는 없다 — 옛 주소의 단계 값은 조용히 무시한다", async () => {
  // 2026-09-15 회장 지시 — 단계(기초·심화)를 화면에서 걷었다. 예전에 공유된
  // ?qs=기초 같은 주소로 들어와도 화면은 그대로 선다.
  const html = await renderHtml("/business/brokerage?qs=%EA%B8%B0%EC%B4%88&ds=%EC%8B%AC%ED%99%94");
  assert.doesNotMatch(html, /단계 고르기/);
  assert.match(html, /M&(amp;)?A 중개 평가문제/);
  for (const leak of [/"answer":/, /"explanation":/, /"intent":/]) assert.doesNotMatch(html, leak);
});

test("출제자 입장은 새 창으로 열린다", async () => {
  // 회장 지시 — 출제 도중 홈페이지를 보실 때 쓰시던 화면이 사라지지 않게 한다
  const html = await renderHtml("/");
  const link = html.match(/<a[^>]*class="footer-admin"[^>]*>/)?.[0] ?? "";
  assert.ok(link, "출제자 입장 링크가 있어야 한다");
  assert.match(link, /target="_blank"/);
  // 새 창에 원래 창을 넘겨주지 않는다
  assert.match(link, /noopener/);
});

test("인증 링크가 실패하면 로그인 화면이 이유를 말한다", async () => {
  // 아무 말 없이 로그인 화면만 띄우면, 인증을 마쳤다고 믿는 분이 되돌아간다
  const html = await renderHtml("/login?auth=othertab");
  assert.match(html, /가입하신 브라우저가 아닌 곳에서 열렸습니다/);
  const plain = await renderHtml("/login");
  assert.doesNotMatch(plain, /가입하신 브라우저가 아닌 곳에서/);
});

test("자료 읽기 화면은 없는 자료에 404로 답한다", async () => {
  // 붙여넣은 글로 올린 자료는 /library/<id> 에서 읽는다. 없는 번호나 엉뚱한
  // 값에는 오류 화면이 아니라 404 가 떠야 한다.
  for (const path of ["/library/999999", "/library/abc"]) {
    const res = await render(path);
    assert.equal(res.status, 404, `${path} should 404`);
  }
});

test("첫 화면 회사소개에는 설립·업무 영역 칸이 없고, 기사·칼럼 게시판이 선다", async () => {
  // 회장 지시(2026-09-15) — 오른쪽 사실 칸을 걷고, 기사·칼럼은 게시판으로 전체를 보인다
  const html = await renderHtml("/");
  assert.doesNotMatch(html, /<dt>설립<\/dt>/);
  assert.doesNotMatch(html, /<dt>업무 영역<\/dt>/);
  assert.match(html, /기사 · 칼럼/);
  assert.match(html, /co-board-wrap/);
});

test("관리자 링크는 네비게이션 바와 모든 화면의 하단에 있다", async () => {
  // 회장 지시(2026-09-15) — 하단과 네비게이션 바 양쪽. 새 창으로 열리고 검색은 따라오지 않는다.
  const home = await renderHtml("/");
  assert.match(home, /class="co-nav-admin"[^>]*href="\/admin"[^>]*target="_blank"/);
  for (const path of ["/", "/business/brokerage", "/insights"]) {
    const html = await renderHtml(path);
    const m = html.match(/<a[^>]*class="footer-admin"[^>]*>/)?.[0] ?? "";
    assert.ok(m, `${path}: 하단에 관리자 링크가 있어야 한다`);
    assert.match(m, /target="_blank"/); assert.match(m, /nofollow/); assert.match(m, /noopener/);
  }
});

test("직원채용은 응시 화면으로 이어지고, 그 화면이 실제로 선다", async () => {
  // 회장 지시(2026-09-16) — 문제를 풀고 그 자리에서 「직원채용」을 골라 지원한다
  const home = await renderHtml("/");
  assert.match(home, /href="\/careers"/, "첫 화면에서 응시 화면으로 가는 길이 없다");
  // 옛 「준비 중」 표시는 걷어냈다
  assert.doesNotMatch(home, /임직원 채용시험문제 게시판/);

  const html = await renderHtml("/careers");
  assert.match(html, /임직원 채용시험/);
  assert.match(html, /지원 의사/);
  // 지원 구분을 고르는 자리가 있어야 "직원채용을 선택해 보낸다"가 성립한다
  assert.match(html, /직원채용/);
  assert.match(html, /인턴십/);
  // 합격선은 회사 소개 문구와 같은 값을 쓴다
  assert.match(html, /80점/);
  // 개인정보를 받는 화면이므로 동의 없이 보낼 수 없다
  assert.match(html, /개인정보처리방침/);
});

test("채용시험 화면에 정답이 실리지 않는다", async () => {
  // 시험지에 답이 인쇄되어 나가는 것과 같은 사고를 막는다.
  // 데이터베이스가 없는 검사 환경에서는 문제 자체가 비지만, 정답을 담는
  // 자리 이름이 화면에 나타나는 것만으로도 경로가 열렸다는 뜻이다.
  const html = await renderHtml("/careers");
  for (const leak of [/"answer"/, /"explanation"/, /"intent"/, /정답:/]) {
    assert.doesNotMatch(html, leak, `${leak} 가 응시 화면에 실렸다`);
  }
});

test("Q&A 는 묻고 답하는 게시판이다", async () => {
  // 회장 지시(2026-09-16) — Q&A 를 실제 묻고 답하는 형태로
  const home = await renderHtml("/");
  assert.match(home, /href="\/qna"/, "첫 화면에서 게시판으로 가는 길이 없다");

  const html = await renderHtml("/qna");
  assert.match(html, /묻고 답하기/);
  assert.match(html, /자주 묻는 질문/, "자주 묻는 질문을 없애지 않는다 — 같은 질문이 쌓이는 것을 막는다");
  // 자주 묻는 질문은 게시판 모양이다 — 데이터베이스가 없는 검사 환경에서는 처음 여섯이 선다
  for (const page of [html, home]) {
    assert.match(page, /qa-list--faq/, "자주 묻는 질문이 게시판 모양이 아니다");
    assert.match(page, /업무 의뢰는 어떤 절차로 진행됩니까\?/, "처음 질문이 사라졌다");
    assert.match(page, /업무자료와 실무 문제는 어떻게 연결됩니까\?/, "처음 질문이 사라졌다");
  }
  assert.match(html, /질문 남기기/);
  // 누구나 물을 수 있어야 게시판이다
  assert.match(html, /비밀글로 보내기/);
  assert.match(html, /개인정보처리방침/);
});

test("Q&A 화면에 남의 이메일이 실리지 않는다", async () => {
  // 질문자의 이메일은 회신을 위해 받을 뿐, 어떤 공개 화면에도 나가지 않는다
  const html = await renderHtml("/qna");
  assert.doesNotMatch(html, /"email"\s*:/);
  assert.doesNotMatch(html, /\bsecret\s*:\s*true/);
});

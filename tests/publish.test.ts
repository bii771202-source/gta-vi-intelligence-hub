import assert from "node:assert/strict";
import { test } from "node:test";
import { publishBlocker } from "../src/lib/publish.ts";

const testRecords = [{
  platform: "PS5",
  gameVersion: "1.0.0",
  testedAt: "2026-12-16",
  steps: ["依照記錄重現一次"],
}];

test("S 到 D 級部分核實及未核實資料符合公開資格；已核實必須具備合格來源", () => {
  const officialSource = {
    sourceRef: "official-source-1",
    sourceId: "rockstar",
    sourceKind: "official" as const,
    verificationEligible: true,
    url: "https://www.rockstargames.com/VI",
    readStatus: "full_content" as const,
  };

  for (const credibility of ["S", "A", "B", "C", "D"] as const) {
    assert.equal(
      publishBlocker({
        credibility,
        ...(credibility === "A" ? { testRecords } : {}),
        ...(credibility === "A" ? { humanReviewed: true } : {}),
        verificationStatus: "verified",
        sources: [officialSource],
      }),
      null,
    );
    assert.ok(
      publishBlocker({ credibility, verificationStatus: "partially_verified" }),
    );
    assert.equal(
      publishBlocker({
        credibility,
        ...(credibility === "A" ? { testRecords } : {}),
        ...(credibility === "A" ? { humanReviewed: true } : {}),
        verificationStatus: "unverified",
      }),
      null,
    );
  }

  assert.ok(publishBlocker({ credibility: "A", verificationStatus: "verified" }));
  assert.ok(publishBlocker({ credibility: "A", verificationStatus: "verified", testRecords, sources: [officialSource] }));
  assert.equal(
    publishBlocker({ credibility: "A", verificationStatus: "verified", testRecords, humanReviewed: true, sources: [officialSource] }),
    null,
  );
});

test("部分核實至少需要一筆直接且可讀取的來源", () => {
  const readableSource = {
    sourceRef: "media-source-1",
    sourceId: "media-one",
    sourceKind: "media" as const,
    verificationEligible: false,
    url: "https://one.example/article",
    readStatus: "full_content" as const,
  };

  assert.equal(
    publishBlocker({
      credibility: "C",
      verificationStatus: "partially_verified",
      sources: [readableSource],
    }),
    null,
  );

  const invalidSources = [
    { ...readableSource, sourceRef: undefined },
    { ...readableSource, url: undefined },
    { ...readableSource, relation: "warning" },
    { ...readableSource, readLimit: "僅讀取標題" },
    { ...readableSource, readStatus: "metadata_only" as const },
    { ...readableSource, readStatus: undefined },
  ];

  for (const source of invalidSources) {
    assert.ok(
      publishBlocker({
        credibility: "C",
        verificationStatus: "partially_verified",
        sources: [source],
      }),
    );
  }
});

test("兩個獨立且具資格的媒體來源可以支持 verified", () => {
  const sources = [
    {
      sourceRef: "media-source-1",
      sourceId: "media-one",
      sourceKind: "media" as const,
      verificationEligible: true,
      independenceGroup: "publisher-one",
      url: "https://one.example/article",
      readStatus: "full_content" as const,
    },
    {
      sourceRef: "media-source-2",
      sourceId: "media-two",
      sourceKind: "media" as const,
      verificationEligible: true,
      independenceGroup: "publisher-two",
      url: "https://two.example/article",
      readStatus: "partial_content" as const,
    },
  ];

  assert.equal(
    publishBlocker({
      credibility: "A",
      testRecords,
      humanReviewed: true,
      verificationStatus: "verified",
      sources,
    }),
    null,
  );

  assert.ok(
    publishBlocker({
      credibility: "A",
      verificationStatus: "verified",
      sources: [
        sources[0]!,
        { ...sources[1]!, independenceGroup: "publisher-one" },
      ],
    }),
  );

  assert.ok(
    publishBlocker({
      credibility: "A",
      verificationStatus: "verified",
      sources: [
        sources[0]!,
        { ...sources[1]!, url: sources[0]!.url },
      ],
    }),
  );

  assert.ok(
    publishBlocker({
      credibility: "A",
      verificationStatus: "verified",
      sources: [
        sources[0]!,
        { ...sources[1]!, verificationEligible: false },
      ],
    }),
  );
});

test("社群推測與未證實爆料不得標記 verified", () => {
  const source = {
    sourceRef: "official-source-1",
    sourceId: "rockstar",
    sourceKind: "official" as const,
    verificationEligible: true,
    url: "https://www.rockstargames.com/VI",
    readStatus: "full_content" as const,
  };

  for (const contentNature of ["community_speculation", "rumor"] as const) {
    assert.ok(
      publishBlocker({
        credibility: "A",
        contentNature,
        verificationStatus: "verified",
        sources: [source],
      }),
    );
  }
});

test("X 級、過期、待查證及缺少查證狀態的資料不得公開", () => {
  assert.ok(publishBlocker({ credibility: "X", verificationStatus: "verified" }));
  assert.ok(publishBlocker({ credibility: "S", verificationStatus: "verified", expired: { note: "x" } }));
  assert.ok(publishBlocker({ credibility: "C", verificationStatus: "pending" }));
  assert.ok(publishBlocker({ credibility: "C" }));
});


test("主線與支線任務沒有步驟時不得公開", () => {
  assert.ok(
    publishBlocker({
      credibility: "A",
      verificationStatus: "verified",
      category: "main-missions",
    }),
  );
  assert.ok(
    publishBlocker({
      credibility: "A",
      verificationStatus: "verified",
      category: "side-missions",
      steps: [],
    }),
  );
});

test("未標示章節不要求章節來源", () => {
  assert.equal(
    publishBlocker({
      credibility: "A",
      testRecords,
      humanReviewed: true,
      verificationStatus: "unverified",
      category: "easter-eggs",
      chapter: "未標示",
    }),
    null,
  );
});

test("任務和彩蛋填入章節時必須引用有效的直接來源", () => {
  const base = {
    credibility: "A" as const,
    testRecords,
    humanReviewed: true,
    verificationStatus: "verified" as const,
    category: "easter-eggs" as const,
    chapter: "第三章",
    chapterSourceIds: ["chapter-source-1"],
    sources: [{
      sourceRef: "chapter-source-1",
      sourceId: "rockstar",
      sourceKind: "official" as const,
      verificationEligible: true,
      url: "https://www.rockstargames.com/VI",
      readStatus: "full_content" as const,
    }],
  };

  assert.equal(publishBlocker(base), null);
  // 章節參考來源不必具備事實核實資格，但必須直接且可讀取。
  assert.equal(
    publishBlocker({
      ...base,
      sources: [
        {
          ...base.sources[0],
          verificationEligible: false,
        },
        {
          sourceRef: "verification-source-1",
          sourceId: "rockstar",
          sourceKind: "official" as const,
          verificationEligible: true,
          url: base.sources[0].url,
          readStatus: "full_content" as const,
        },
      ],
    }),
    null,
  );


  assert.ok(publishBlocker({
    ...base,
    chapterSourceIds: [],
  }));

  assert.ok(publishBlocker({
    ...base,
    chapterSourceIds: undefined,
  }));

  assert.ok(publishBlocker({
    ...base,
    sources: [],
  }));

  assert.ok(publishBlocker({
    ...base,
    chapterSourceIds: ["chapter-source-1", "chapter-source-1"],
  }));

  assert.ok(publishBlocker({
    ...base,
    sources: [{
      sourceRef: "chapter-source-1",
      readStatus: "metadata_only",
    }],
  }));

  assert.ok(publishBlocker({
    ...base,
    sources: [{
      sourceRef: "chapter-source-1",
      readStatus: "inaccessible",
    }],
  }));

  assert.ok(publishBlocker({
    ...base,
    sources: [{
      sourceRef: "chapter-source-1",
      readStatus: "full_content",
      readLimit: "title_and_first_sentence",
    }],
  }));

  assert.ok(publishBlocker({
    ...base,
    sources: [{
      sourceRef: "chapter-source-1",
      readStatus: "full_content",
      relation: "warning",
    }],
  }));
});

test("任務步驟必須引用唯一且可讀取的直接來源", () => {
  const base = {
    credibility: "A" as const,
    testRecords,
    humanReviewed: true,
    verificationStatus: "verified" as const,
    category: "main-missions" as const,
    steps: [{ title: "步驟一", sourceIds: ["mission-guide-step-1"] }],
    sources: [{
      sourceRef: "mission-guide-step-1",
      sourceId: "rockstar",
      sourceKind: "official" as const,
      verificationEligible: true,
      url: "https://www.rockstargames.com/VI",
      readStatus: "full_content" as const,
    }],
  };

  assert.equal(publishBlocker(base), null);
  // 任務步驟參考來源不必具備事實核實資格，但必須直接且可讀取。
  assert.equal(
    publishBlocker({
      ...base,
      sources: [
        {
          ...base.sources[0],
          verificationEligible: false,
        },
        {
          sourceRef: "verification-source-1",
          sourceId: "rockstar",
          sourceKind: "official" as const,
          verificationEligible: true,
          url: base.sources[0].url,
          readStatus: "full_content" as const,
        },
      ],
    }),
    null,
  );

  assert.ok(publishBlocker({
    ...base,
    sources: [{ sourceRef: "mission-guide-step-1", readStatus: "metadata_only" }],
  }));
  assert.ok(publishBlocker({
    ...base,
    sources: [{ sourceRef: "mission-guide-step-1", readStatus: "inaccessible" }],
  }));
  assert.ok(publishBlocker({
    ...base,
    sources: [{
      sourceRef: "mission-guide-step-1",
      readStatus: "full_content",
      readLimit: "title_and_first_sentence",
    }],
  }));
  assert.ok(publishBlocker({
    ...base,
    sources: [{ sourceRef: "mission-guide-step-1" }],
  }));
  assert.ok(publishBlocker({
    ...base,
    sources: [{
      sourceRef: "mission-guide-step-1",
      readStatus: "full_content",
      relation: "warning",
    }],
  }));
  assert.ok(publishBlocker({
    ...base,
    sources: [
      { sourceRef: "mission-guide-step-1", readStatus: "full_content" },
      { sourceRef: "mission-guide-step-1", readStatus: "partial_content" },
    ],
  }));
});

test("任務步驟引用不存在的 sourceRef 時不得公開", () => {
  assert.ok(publishBlocker({
    credibility: "A",
    verificationStatus: "verified",
    category: "main-missions",
    steps: [{ sourceIds: ["missing-source"] }],
    sources: [],
  }));
});

import { CATEGORIES, type CategorySlug } from "./types.ts";
import type { SiteDoc } from "./search.ts";
import { normalizeUrl } from "./dedupe.ts";
import { normalizeLabels } from "./places.ts";

export const groups = [
  ["story","章節與任務","chapters main-missions side-missions","M4 4h12l4 4v12H4z M8 10h8M8 15h6"],
  ["atlas","遊戲圖鑑","locations characters vehicles weapons items wildlife cheats","M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 0-4-2-9 0zM12 6v14"],
  ["style","穿搭助手","clothing hairstyles accessories","M8 3a4 4 0 0 0 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5z"],
  ["wealth","金錢與經營","money businesses properties crime","M3 6h17v14H3zM3 6l14-4v4M21 11h-7v5h7z"],
  ["secrets","彩蛋與解謎","easter-eggs puzzles","M10 3h4l2 4 5 1-3 5 1 6-7-3-7 3 1-6-3-5 5-1z"],
  ["collect","收藏與挑戰","collectibles trophies challenges","M7 3h10v6a5 5 0 0 1-10 0zM7 5H3q0 8 5 7M17 5h4q0 8-5 7M12 14v6M7 21h10"],
  ["radio","電台與音樂","radio","M3 7h18v13H3zM3 7l15-5M6 11h6M6 15h6M18 14a2 2 0 1 0-4 0 2 2 0 1 0 4 0"],
  ["play","綜合攻略","tips activities","M6 6h12q3 0 4 12l-2 1-5-4H9l-5 4-2-1Q3 6 6 6zM6 11h4M8 9v4M16 10h1"]
] as const;
export const groupFor=(slug:string)=>groups.find(g=>g[2].split(" ").includes(slug))!;
export const label=(slug:string)=>CATEGORIES.find(c=>c.slug===slug)!.name;

const rules: [CategorySlug,string,RegExp][]=[
 ["chapters","分歧與結局",/結局|選擇|ending/i],["chapters","可錯過內容",/錯過|missable/i],
 ["locations","商店與服務",/店|商場|shop|store/i],["locations","區域與城市",/州|港|市|島|區|city|leonida/i],
 ["money","寶藏與打撈",/寶藏|潛水|treasure/i],["money","儲蓄與保管",/存款|藏款|儲蓄/i],
 ["vehicles","摩托車",/機車|摩托|motorcycle/i],["vehicles","船艇與飛行器",/船|飛機|直升機|boat|plane/i],
 ["vehicles","稀有載具",/特殊|稀有|金色|rare/i],["weapons","改裝與配件",/改裝|消音|配件/i],
 ["collectibles","卡片與刊物",/卡|書|雜誌|漫畫/],["collectibles","壁畫與街頭藝術",/壁畫|塗鴉/],
 ["tips","操作與設定",/操作|設定|按鍵/],["tips","新手與卡關",/新手|卡關|初期/],
 ["activities","狩獵與釣魚",/釣魚|狩獵/],["activities","體能訓練",/健身|心肺|力量/],
 ["challenges","特技與競速",/特技|競速/],["accessories","手錶",/錶|手表/],
 ["crime","通緝與逃脫",/通緝|逃脫/],["radio","曲目與歌單",/歌單|曲目/],
 ["businesses","商業經營",/經營|收益/],["properties","安全屋",/安全屋/]
];
export function topic(d:Pick<SiteDoc,"titleZh"|"category"|"tags">,chapter?:string){
  if(chapter && chapter!=="未標示" && groupFor(d.category)[0]==="story") return chapter;
  return rules.find(([slug,,re])=>slug===d.category && re.test([d.titleZh,...d.tags].join(" ")))?.[1]??label(d.category);
}

export type Reference={category:CategorySlug;title:string;href:string;summary:string;entity?:string;mission?:string};
const key=(s:string)=>normalizeLabels(s.normalize("NFKC").toLowerCase()).replace(/俠盜獵車手\s*6|gta\s*(?:vi|6)|攻略|[\p{P}\p{Z}\s]/gu,"");
export function mergeReferences(rows:Reference[]){
  const seen=new Set<string>();
  const rank=(r:Reference)=>Number(!r.href.startsWith("https://oplay.cc/"))*2 + Number(normalizeUrl(r.href)!==new URL(r.href).href);
  return [...rows].sort((a,b)=>rank(a)-rank(b)).filter(r=>{
    const keys=[normalizeUrl(r.href),"t"+key(r.title),...(r.summary?["s"+key(r.summary)]:[]),
      ...(r.entity?["e"+r.category+key(r.entity)]:[]),...(r.mission?["m"+key(r.mission)]:[])];
    if(keys.some(k=>seen.has(k)))return false;
    keys.forEach(k=>seen.add(k));return true;
  });
}
const op=(category:CategorySlug,title:string,path:string,summary:string):Reference=>({category,title,href:"https://oplay.cc/gta6/"+path,summary});
export const reading=mergeReferences([
 op("locations","雷歐奈達州行政區","notes/leonida","先對照郡名與區域，再查相關人物。"),
 op("tips","徒手格鬥","notes/melee","按招式查找近戰操作。"),
 op("tips","常見操作疑問","notes/faq","排查檢查點重試等操作問題。"),
 op("activities","體型變化","notes/physique","查閱飲食與體型變化的關聯。"),
 op("crime","犯罪側寫","notes/mechanics","比較各級側寫的影響及變動條件。"),
 op("items","版本獎勵","notes/rewards","核對版本資格，再查領取位置。"),
 op("radio","電台解鎖方式","notes/radio","查找隱藏頻道與談話節目。"),
 op("tips","遊戲用語對照","notes/glossary","查找名稱與術語。"),
 op("crime","銀行與金庫","notes/banks","按目標類型查準備事項。"),
 op("money","收益方式比較","notes/money-top8","比對各種收入管道。"),
 op("businesses","機車改裝據點","notes/bike-mod-shops","查找兩輪車改裝服務。"),
 op("vehicles","載具出現位置","notes/vehicle-spawns","依車款查找出現地點。"),
 op("weapons","金色武器","notes/gold-weapons","核對武器外觀與取得方式。"),
 op("vehicles","車速比較","notes/fastest-cars","依用途比較車款速度。"),
 op("collectibles","劇情雜誌","notes/story-magazines","推進故事前查雜誌收集時機。"),
 op("characters","傑森與露西亞的關係","notes/romance","查詢角色互動與關係等級。"),
 op("activities","休閒活動索引","notes/activities","依遊玩方式選擇活動。"),
 op("challenges","特技跳躍","notes/stunts","查閱起跳位置及挑戰提示。"),
 op("challenges","靶場金牌","notes/ranges","按射擊項目查練習要點。"),
 op("wildlife","傳奇動物","notes/legendary-animals","查找特殊動物線索。"),
 op("side-missions","隨機事件","notes/events","比對事件條件及可能獎勵。"),
 op("vehicles","車款圖鑑","cards/vehicle","按車身形式與用途找車。"),
 op("weapons","武器圖鑑","cards/weapon","依裝備類別查找武器。"),
 op("characters","角色圖鑑","cards/char","依人物查閱資料。"),
 op("clothing","造型圖鑑","cards/style","依造型類別找單品。"),
 {category:"items",title:"鑰匙克隆器",summary:"查找取得工具的條件。",href:"https://www.entertainment14.net/blog/post/111014448-俠盜獵車手-6-gta-6-鑰匙克隆器獲得方法"},
 {category:"collectibles",title:"雕塑掃描",summary:"對照尚未完成掃描的雕塑。",href:"https://www.entertainment14.net/blog/post/111014465-俠盜獵車手-6-gta-6-全部雕塑掃描位置"},
 {category:"activities",title:"街機遊戲據點",summary:"按場地查找街機。",href:"https://www.entertainment14.net/blog/post/111014463-俠盜獵車手-6-gta-6-所有街機遊戲地點"},
 {category:"tips",title:"搭檔間轉交物品",summary:"查找轉交物品的操作。",href:"https://www.entertainment14.net/blog/post/111014461-俠盜獵車手-6-gta-6-物品交給搭檔方法"},
 {category:"tips",title:"遊戲時間換算",summary:"查閱遊戲內外的時間比例。",href:"https://www.entertainment14.net/blog/post/111014462-俠盜獵車手-6-gta-6-遊戲內一天時長介紹"},

 op("chapters","各章解鎖清單","notes/unlocks","依故事進度找功能與工具。"),
 op("chapters","劇情選擇與後果","notes/choices","按章節回查決定與期限。"),
 op("chapters","可錯過內容","notes/missables","推進任務前查看存檔時機。"),
 op("chapters","結局分歧","notes/endings","包含劇透，適合通關前對照。"),
 ...[
   ["打卡下班","clock-out"],["摩西","moses"],["來歷不明","dubious-provenance"],
   ["保姆大冒險","adventures-in-babysitting"],["保護性拘留","protective-custody"]
 ].map(([mission,path],i)=>({...op("main-missions", "第"+"一二三四五"[i]+"章｜"+mission, "chapters/"+(i+1)+"/"+path,"查閱〈"+mission+"〉任務步驟與選擇。"),mission})),
 {...op("side-missions","柯克｜尋找臭鼬猿","c/mission.kirk","查閱柯克支線與不同選項。"),mission:"柯克"},
 op("main-missions","主線流程","progress","依章節查閱任務順序與報酬。"),
 op("side-missions","陌生人支線","notes/strangers","查閱角色限制與支線條件。"),
 op("vehicles","稀有載具","notes/standout-vehicles","按地區或套組尋車。"),
 op("vehicles","金色載具","notes/gold-vehicles","查詢特別外觀車款的相關線索。"),
 op("weapons","武器與護甲拾取","notes/weapon-pickups","對照裝備拾取資訊。"),
 op("wildlife","動物分類索引","cards/animal","瀏覽動物種類與圖鑑。"),
 op("locations","商店與服務地點","notes/where","查動物園、扣押場和服裝店等設施。"),
 op("cheats","作弊碼輸入說明","notes/cheats","對照輸入方法與使用條件。"),
 op("clothing","露西亞套裝","fits/o/uhssrco","參考單品、店家與預算。"),
 op("accessories","手錶與刺青","cards/style?c=名貴錶款","查看配件與造型刊物。"),
 {...op("businesses","改裝商店","notes/mod-shops","按車種查詢改裝服務與店家。"),entity:"載具改裝店"},
 {category:"businesses",title:"全部改裝店位置",entity:"載具改裝店",summary:"改裝據點位置索引。",href:"https://www.entertainment14.net/blog/post/111014632-俠盜獵車手-6-gta-6-全部改裝店位置"},
 op("properties","車庫與財產","notes/garages","比較車庫位置及購置費用。"),
 op("items","護甲與降落傘","notes/weapons","對照裝備用途與商店品項。"),
 op("vehicles","飛行器與軍用載具","notes/aircraft","查看飛機與直升機的取得線索。"),
 op("vehicles","載具登記與交易","notes/cars","追蹤器、交易與叫車常見問題。"),
 op("money","家庭儲蓄與帳戶","notes/savings","查詢章節目標與存款規劃。"),
 op("money","章節收入","notes/money","比較不同階段的收入與銷贓方式。"),
 op("crime","搶劫據點","notes/robberies","行動前查看準備清單。"),
 op("crime","解除通緝","notes/wanted","依警戒程度查詢逃脫方法。"),
 op("easter-eggs","地區彩蛋","eggs","依區域探索隱藏事件。"),
 op("puzzles","保險箱與密碼門","notes/safe-codes","分辨固定密碼與需自行尋找的線索。"),
 op("collectibles","收藏品分類","notes/collectibles","收藏卡、壁畫、雜誌、紅鶴與其他收集物。"),
 op("trophies","白金與完成度","notes/completion","比較獎盃與完成率的要求。"),
 op("challenges","挑戰清單","notes/challenges","規劃挑戰與特技項目的先後順序。"),
 op("radio","Flash FM｜電台與歌單","radio","曲目選介：Addison Rae〈Fame is a Gun〉、Billie Eilish〈LUNCH〉。至原站收聽。"),
 op("tips","操作與設定","notes/controls","查按鍵、視角與移動操作。"),
 op("tips","新手卡關","notes/stuck","找不到任務或無法推進時的排查清單。"),
 op("activities","狩獵與釣魚","notes/hunting-fishing","查找魚餌、釣點與狩獵裝備。"),
 op("activities","體能訓練","notes/stats","對照力量、心肺與專注力的練習方法。"),
 {category:"properties",title:"傑森住家翻修",summary:"依屋外樓梯與車道的相對位置查找修繕材料。",href:"https://www.entertainment14.net/blog/post/111014588-俠盜獵車手-6-gta-6-傑森房屋翻新修復位置一覽"},
 {category:"puzzles",title:"暗夜聖光｜棋盤謎題",summary:"先區分固定棋子和可移動棋子，再比對自己的盤面。",href:"https://www.entertainment14.net/blog/post/111014532-俠盜獵車手-6-gta-6-暗夜聖光解謎攻略"},
 {category:"puzzles",title:"貝爾岬島｜燈塔線索",summary:"依文章順序對照舞台、燈塔及小屋的調查線索。",href:"https://www.entertainment14.net/blog/post/111014621-俠盜獵車手-6-gta-6-貝爾岬島解謎攻略及雄光無限好老哥"}
]);

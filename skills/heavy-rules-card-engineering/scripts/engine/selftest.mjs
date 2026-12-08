/**
 * 规则引擎自测：node scripts/engine/selftest.mjs
 * 覆盖：种子可复现 / 真骰强制纠偏 / 暴击 / 多目标 AOE / 治疗与濒死复苏 / 双语内联建档 / 嵌套括号骰式
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createEngine } = require('./rules_engine.js');
const engine = createEngine();

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mkSd = () => ({
  主角: { 基础信息: { 姓名: '艾琳' }, 等阶: '精英', 基础属性: { 力量: 14, 敏捷: 14 }, 基础状态: { HP: { 当前: 40, 最大: 40 }, MP: { 当前: 20, 最大: 20 }, SP: { 当前: 10, 最大: 10 } } },
  同伴: { 罗兰: { 等阶: '普通', 基础属性: { 力量: 10 }, 基础状态: { HP: { 当前: 0, 最大: 30 }, MP: { 当前: 0, 最大: 0 }, SP: { 当前: 0, 最大: 0 } } } },
});
let n = 0;
const ok = (name) => console.log(`  ✅ ${++n}. ${name}`);

// 1. 同种子可复现
{
  const a = engine.rewriteMessage(mkSd(), '@dmg(艾琳, 罗兰, 3d8+2)', { rng: mulberry32(7) }).text;
  const b = engine.rewriteMessage(mkSd(), '@dmg(艾琳, 罗兰, 3d8+2)', { rng: mulberry32(7) }).text;
  assert.equal(a, b); ok('同一种子两次结算完全一致（离线蒙特卡洛前提）');
}
// 2. 真骰强制纠偏：d20 必为 3，AI 却写了「成功」
{
  const msg = '<检定结算>\n| 掷骰: @roll(艾琳, 力量, DC=18) |\n| 判定结果: 成功 |\n</检定结算>';
  const r = engine.rewriteMessage(mkSd(), msg, { rng: () => 0.1 });
  assert.match(r.text, /判定结果:\s*失败\s*\|/); ok('AI 提前瞎写「成功」被真骰强制纠正为「失败」');
}
// 3. 占位符回填 + 自然 1
{
  const msg = '<检定结算>\n| 掷骰: @roll(艾琳, 力量, DC=5) |\n| 判定结果: [待后台回填] |\n</检定结算>';
  const r = engine.rewriteMessage(mkSd(), msg, { rng: () => 0.0 });
  assert.match(r.text, /判定结果:\s*大失败\(自然1\)\s*\|/); ok('占位符回填，自然 1 判大失败');
}
// 4. 战斗结束块「结果: 失败」不被误伤
{
  const msg = '<战斗结算>\n| 掷骰: @roll(艾琳, 力量, DC=5) |\n| 结果: 失败 |\n</战斗结算>';
  const r = engine.rewriteMessage(mkSd(), msg, { rng: () => 0.9 });
  assert.match(r.text, /\| 结果: 失败 \|/); ok('战斗结束块「结果: 失败」不被强覆盖误伤');
}
// 5. 暴击骰数翻倍
{
  const r = engine.rewriteMessage(mkSd(), '@dmg(艾琳, 罗兰, 2d6, 暴击=true)', { rng: mulberry32(1) });
  assert.match(r.text, /4d6\[/); ok('暴击时骰数翻倍（2d6→4d6）');
}
// 6. 内联敌人：扣血、已击破、跨楼层接续
{
  const sd = mkSd();
  const card = '<敌方数据>\n[名称|魔狼][等阶|精英][HP|20|20][属性|力量16|敏捷14|体质12|智力3|感知12|魅力6]\n</敌方数据>';
  const r1 = engine.rewriteMessage(sd, card + '\n@dmg(艾琳, 魔狼, 6d8)', { rng: () => 0.99 });
  assert.match(r1.text, /魔狼 HP 20→0\/20 · 已击破/);
  const r2 = engine.rewriteMessage(sd, '@dmg(艾琳, 魔狼, 1d4)', { rng: () => 0.5, historyTexts: [r1.text] });
  assert.match(r2.text, /魔狼 HP 0→0\/20/); ok('敌方内联建档扣血 + 已击破 + 跨楼层接续残血');
}
// 7. 治疗：濒死复苏 + 多目标
{
  const sd = mkSd();
  const r = engine.rewriteMessage(sd, '@heal(艾琳, 罗兰、艾琳, 4d8)', { rng: () => 0.99 });
  assert.match(r.text, /罗兰 HP 0→\d+\/30 · 濒死复苏/); ok('群体治疗 + 0HP 濒死复苏标注');
}
// 8. 我方归零 → 濒死昏迷；溢出 ≥ 最大血 → 瞬间死亡
{
  const r1 = engine.rewriteMessage(mkSd(), '@dmg(艾琳, 艾琳, 6d8)', { rng: () => 0.99 });
  assert.match(r1.text, /濒死昏迷/);
  const r2 = engine.rewriteMessage(mkSd(), '@dmg(艾琳, 艾琳, 10d8)', { rng: () => 0.99 });
  assert.match(r2.text, /瞬间死亡/);
  ok('我方归零标「濒死昏迷」，溢出≥最大血标「瞬间死亡」（区别于敌方「已击破」）');
}
// 9. 多目标 AOE 拆分
{
  const sd = mkSd();
  sd.同伴.罗兰.基础状态.HP.当前 = 30;
  const r = engine.rewriteMessage(sd, '@dmg(艾琳, 艾琳、罗兰, 1d4)', { rng: () => 0.5 });
  assert.equal(r.events.filter((e) => e.type === 'dmg').length, 2); ok('多目标 AOE 自动拆分为独立扣血事件');
}
// 10. 嵌套括号与纯表达式
{
  const r = engine.rewriteMessage(mkSd(), '@dmg((2d10+6+1d6)*1.8-3)', { rng: mulberry32(3) });
  assert.match(r.text, /点伤害】/); ok('嵌套括号算术骰式');
}
// 11. @cost 与 @init
{
  const sd = mkSd();
  const r = engine.rewriteMessage(sd, '先攻 @init(艾琳, 加值=2) ｜ @cost(艾琳, MP=5, SP=3)', { rng: mulberry32(2) });
  assert.equal(sd.主角.基础状态.MP.当前, 15); assert.equal(sd.主角.基础状态.SP.当前, 7); assert.match(r.text, /先攻 \d+/);
  ok('@init 数值化 + @cost 扣蓝扣体');
}
console.log(`\n🎉 规则引擎自测全部通过（${n} 项）`);

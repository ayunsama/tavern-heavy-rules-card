/**
 * MVU (Zod 4) 变量结构校验与自动迁移模板
 * 说明：配合酒馆助手 mvu_zod.js 使用，提供宽容前置转换以防旧存档崩坏
 */
(function () {
  if (typeof z === 'undefined' || typeof registerMvuSchema !== 'function') {
    console.warn('[MVU Schema] 未检测到 Zod 或 registerMvuSchema，跳过注册');
    return;
  }

  // 宽容数值转换：兼容字符串数字与缺失默认值
  const safeInt = (fallback = 0, min = -999999, max = 999999) =>
    z.preprocess((val) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback;
    }, z.number().int());

  // 宽容资源对象 { 当前, 上限 }
  const ResourceSchema = (defCur = 20, defMax = 20) =>
    z.object({
      当前: safeInt(defCur, 0),
      上限: safeInt(defMax, 1),
    }).default({ 当前: defCur, 上限: defMax });

  const ActorSchema = z.object({
    等级: safeInt(1, 1, 99),
    位阶: z.string().default('见习'),
    生命: ResourceSchema(30, 30),
    法力: ResourceSchema(20, 20),
    体力: ResourceSchema(20, 20),
    属性: z.object({
      力量: safeInt(10, 1, 99),
      敏捷: safeInt(10, 1, 99),
      体质: safeInt(10, 1, 99),
      智力: safeInt(10, 1, 99),
      感知: safeInt(10, 1, 99),
      魅力: safeInt(10, 1, 99),
    }).default({}),
    // 稀疏对象池：仅记录已建立关系的单位/神明，避免冗余膨胀
    羁绊池: z.record(z.string(), safeInt(0, -100, 100)).default({}),
    信仰池: z.record(z.string(), safeInt(0, 0, 100)).default({}),
  });

  const WorldSchema = z.object({
    当前纪元: z.enum(['主线', '终焉', '前传']).default('主线'),
    天数: safeInt(1, 1),
    地点: z.string().default('初始营地'),
  });

  const RootSchema = z.object({
    主角: ActorSchema.default({}),
    世界状态: WorldSchema.default({}),
  });

  registerMvuSchema(RootSchema);
})();

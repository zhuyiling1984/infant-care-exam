/* 站点配置：部署前可修改本文件 */
window.EXAM_CONFIG = {
  title: "育婴师岗位专业能力在线测试",
  subtitle: "0～3岁婴幼儿生活照料 · 保健护理 · 安全教育 · 早期发展",
  org: "上海沅点家政--在线培训系统V1.0",
  durationMinutes: 60,
  passScore: 60,
  deviceDailyLimit: 3,
  secret: "YJ-YYSHI-2026-PILOT-KEY",
  adminPass: "Ydjy-2026",
  showDemo: false,
  demoCodes: [
    { name: "体验考生A", phone: "13800000001", code: "YB-ADEMOA1-HE6Z", paper: "A" },
    { name: "体验考生B", phone: "13800000002", code: "YB-BDEMOB1-CK0E", paper: "B" },
    { name: "体验考生C", phone: "13800000003", code: "YB-CDEMOC1-PNTE", paper: "C" }
  ],
  levels: [
    { min: 90, name: "高级", cls: "g-old", desc: "知识体系完整，可独立上岗并带教新人" },
    { min: 80, name: "中级", cls: "g-mid", desc: "系统掌握0～3岁照护要点，可独立上岗" },
    { min: 70, name: "初级", cls: "", desc: "基本掌握，需在有经验人员指导下工作" },
    { min: 60, name: "入门", cls: "g-low", desc: "具备基础认知，建议完成系统培训后再上岗" },
    { min: 0, name: "未达标", cls: "g-fail", desc: "建议参加系统培训后复测" }
  ]
};

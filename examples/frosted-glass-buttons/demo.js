"use strict";
(() => {
  const root=document.documentElement;
  const status=document.getElementById("demo-status");
  const themes={
    blue:{accent:"#194f79",ink:"#142f44",tint:"#e4f2fc",page:"#f4f9fc",muted:"#4e6476",shadow:"25 79 121"},
    lilac:{accent:"#6a507d",ink:"#332b3b",tint:"#eae3f0",page:"#faf7f4",muted:"#6d5c73",shadow:"106 80 125"},
    rose:{accent:"#85566d",ink:"#46313c",tint:"#f0dfe5",page:"#fcf6f7",muted:"#79606d",shadow:"133 86 109"}
  };
  document.getElementById("theme").addEventListener("change",event=>{
    const theme=themes[event.target.value];
    root.style.setProperty("--fg-accent",theme.accent);
    root.style.setProperty("--fg-ink",theme.ink);
    root.style.setProperty("--fg-tint",theme.tint);
    root.style.setProperty("--fg-shadow-rgb",theme.shadow);
    root.style.setProperty("--demo-page",theme.page);
    root.style.setProperty("--demo-ink",theme.ink);
    root.style.setProperty("--demo-muted",theme.muted);
    status.textContent="已切换为"+event.target.selectedOptions[0].textContent+"。";
  });
  const copies={overview:"概览：查看内容摘要。",data:"数据：查看详细数据。",settings:"设置：调整显示偏好。"};
  document.querySelectorAll("[data-segmented]").forEach(group=>{
    group.addEventListener("click",event=>{
      const button=event.target.closest("button[data-view]");
      if(!button||button.disabled)return;
      group.querySelectorAll("button").forEach(peer=>peer.setAttribute("aria-pressed",String(peer===button)));
      document.getElementById("selection-copy").textContent=copies[button.dataset.view];
    });
  });
  document.querySelectorAll("[data-action]").forEach(button=>button.addEventListener("click",()=>{
    status.textContent="已触发："+button.dataset.action+"。";
  }));
  document.getElementById("pin").addEventListener("click",event=>{
    const button=event.currentTarget;
    const pressed=button.getAttribute("aria-pressed")!=="true";
    button.setAttribute("aria-pressed",String(pressed));
    status.textContent=pressed?"已固定当前选择。":"已取消固定。";
  });
  document.getElementById("range").addEventListener("change",event=>{
    status.textContent="显示范围："+event.target.value+"。";
  });
  document.getElementById("submit-demo").addEventListener("click",event=>{
    const button=event.currentTarget;
    button.disabled=true;
    button.setAttribute("aria-busy","true");
    button.textContent="提交中…";
    document.getElementById("completion").textContent="";
    setTimeout(()=>{
      button.disabled=false;
      button.setAttribute("aria-busy","false");
      button.textContent="模拟提交";
      document.getElementById("completion").textContent="操作完成";
      status.textContent="模拟提交完成。";
    },1200);
  });
})();

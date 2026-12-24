(function(){
  "use strict";
  var contact = document.getElementById("contact-link");
  if(/^https:\/\/(?:www\.)?facebook\.com\//.test(SITE.FACEBOOK_URL)){
    contact.href = SITE.FACEBOOK_URL;
    contact.textContent = "分會 Facebook 粉專";
    contact.rel = "noopener noreferrer";
  }
  var choice = document.getElementById("choice");
  var restore = document.getElementById("restore-analytics");
  function showChoice(){
    try{
      var signal = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
      var disabled = localStorage.getItem("md_notrack") === "1";
      restore.hidden = signal || !disabled;
      choice.textContent = signal ? "本瀏覽器已要求不追蹤，本站將停用流量分析。"
        : disabled ? "已在這個瀏覽器停用 Google Analytics。" : "這個瀏覽器目前允許流量分析。";
    }catch(e){ choice.textContent = "本瀏覽器無法儲存偏好，本站將停用流量分析。"; }
  }
  restore.addEventListener("click", function(){
    try{ localStorage.removeItem("md_notrack"); }catch(e){}
    showChoice();
  });
  window.addEventListener("storage",showChoice);
  showChoice();
})();

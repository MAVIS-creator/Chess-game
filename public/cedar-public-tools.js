// Progressive enhancement: historical entries remain accessible without JS.
const controls=document.querySelector("[data-release-filters]");
if(controls){
 const category=document.querySelector("#release-category"),year=document.querySelector("#release-year"),status=document.querySelector("#release-count");
 const entries=[...document.querySelectorAll(".cedar-release-entry")];
 const apply=()=>{let count=0;for(const e of entries){const visible=(category.value==="all"||e.dataset.category===category.value)&&(year.value==="all"||e.dataset.year===year.value);e.hidden=!visible;if(visible)count++;}status.textContent=count+" recorded milestones";};
 category.addEventListener("change",apply);year.addEventListener("change",apply);
 window.addEventListener("hashchange",()=>{category.value="all";year.value="all";apply();});
 controls.hidden=false;apply();
}

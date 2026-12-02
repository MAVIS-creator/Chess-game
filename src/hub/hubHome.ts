import { h,button,card,metrics,val,type Hub,type Row } from "./hubCore";

export function overview(hub:Hub,data:Row) {
  const s=data.progress||{};
  metrics(hub.pane,[
    ["Games played",val(s.total||0),"Against Cedar AI"],
    ["Recorded score",s.scoreRate==null?"—":s.scoreRate+"%","Wins plus half of draws"],
    ["Training goals",val(data.activeGoals||0),"Active practice targets"],
    ["Notifications",val(data.unreadNotifications||0),"Unread account updates"]
  ]);
  const welcome=card(hub.pane,"Welcome to your chess space",
    "Cedar Chess Play, your study material and account controls are always within reach.");
  const actions=h("div","","ch-actions");
  actions.append(button("Play chess",hub.onBack,"gold"),
    button("Open Coach Arena",()=>hub.study()),
    button("View progress",()=>hub.show("progress"),"outline"),
    button("Review saved games",()=>hub.show("library"),"outline"));
  welcome.append(actions);
  const quick=h("div","","ch-features");
  const links:Array<[string,string,()=>void]>=[
    ["Plans & credits","Check your current tier, balance, payment history and validity.",()=>hub.show("billing")],
    ["Training plan","Log practice sessions and compare saved match performance.",()=>hub.show("progress")],
    ["Notifications","See decisions on payments and replies from Cedar support.",()=>hub.show("notifications")],
    ["Data & privacy","Control learning preferences and export or remove coaching data.",()=>hub.show("privacy")],
    ["Rewards","See only verified unexpired credit gifts.",()=>hub.show("rewards")],
    ["Account help","Questions, policy notices and direct customer support.",()=>hub.show("help")]
  ];
  for(const [title,description,open] of links){
    const b=h("button","","ch-feature");
    b.type="button";b.append(h("strong",title),h("small",description),h("span","Explore →"));
    b.addEventListener("click",open);quick.append(b);
  }
  hub.pane.append(quick);
  const notice=card(hub.pane,"Understand your results",
    "Your saved game record reflects actual matches against Cedar's AI. Score percentages are not verified Elo or FIDE ratings, and model-based training feedback is separate from engine analysis.");
  notice.append(button("Practice with a real chessboard",hub.onBack,"outline"));
}
export function help(hub:Hub,_data:Row) {
  const intro=card(hub.pane,"Help and assistance",
    "Whether you need support with your chess games, billing, imports or account access, Cedar provides a private support conversation.");
  const helpActions=h("div","","ch-actions");
  helpActions.append(button("Open support",hub.onSupport,"gold"),
    button("Check plan options",()=>hub.show("billing"),"outline"));
  intro.append(helpActions);
  const faq=card(hub.pane,"Common questions","Choose a question to read an answer.");
  const questions:Array<[string,string]>=[
    ["Does normal Cedar chess cost anything?","The normal Play experience remains free. Premium hosted conversational coaching may require credits or a pass after activation."],
    ["Is my result score an Elo rating?","No. The Progress page uses recorded results from games against Cedar AI. It is a score percentage, not a cross-platform chess-strength rating."],
    ["How does a manual bank transfer work?","Transfer only to the bank recipient shown in Cedar's active billing page. Submit a real transaction reference, then wait for the administrator to verify the actual bank statement. Screenshots do not automatically grant credits."],
    ["Where can I find Chess.com and Lichess imports?","Open Coach Arena, then choose Chess.com or Lichess under the compact import drawer. Previously saved games also appear in Game Library."],
    ["When do credits and passes expire?","Billing shows plan start and expiry timestamps. Gift credits can expire separately from ordinary credits. Free AI usage is subject to daily limits."],
    ["Can Cedar remember my chess weaknesses?","Learning-memory preferences are opt-in. You can review or erase stored notes in Privacy & Data. Automatic advanced memory extraction still needs final testing."],
    ["What if I don't receive credits after payment?","Check Billing & Credits for pending, approved or rejected status. Cedar Support can investigate a reference after the transaction has been checked against bank records."],
    ["Can I appeal a suspension?","Yes. The public support route remains accessible to logged-in restricted users for account appeals and questions."],
    ["Can I export or remove my information?","Privacy & Data offers a recent JSON snapshot and selected deletion controls. For a complete data request or account closure, contact support."],
    ["Does the coach browse YouTube videos itself?","No. Optional video discovery currently returns YouTube search listings; it does not mean Cedar watched or independently verified their lesson content."]
  ];
  for(const [title,answer] of questions){
    const item=h("details","","ch-faq");
    item.append(h("summary",title),h("p",answer));faq.append(item);
  }
  const policies=card(hub.pane,"Service notices",
    "The following information explains current behavior. Formal Terms of Service and the Privacy Policy require operator review before paid public launch.");
  const notes:Array<[string,string]>=[
    ["Payments and refunds","Only prices displayed in an enabled Cedar checkout represent offers. A daily pass grants a limited period; automatic renewal is not implied. Disputed transfers and refunds are reviewed through support under the published payment terms once finalized."],
    ["Privacy","Account data includes chess results, coach preferences and transaction records needed for service delivery. Selected coaching data can be erased; accounting and safety records may require retention under applicable rules. The export tool is a bounded snapshot, not a complete legal data request."],
    ["Coaching accuracy","Conversational AI suggestions can be mistaken. Positions should be verified with chess rules and Stockfish calculations where supported. Professional players' videos are third-party resources, not personalized guarantees."],
    ["Theory books and videos","Uploaded training corpus material must be public-domain, licensed or otherwise authorized. YouTube search results are links only; their inclusion does not imply endorsement or a verified lesson."],
    ["Rewards and availability","Optional ad-earned credits are disabled until an approved ad network and server-verified reward flow are launched. Models, video search and expressive voice depend on their provider configuration and quota limits."],
    ["Account safety","Cedar admins use restricted roles and audit logs. Never provide banking credentials or passwords in support chats; only follow payment instructions published inside the signed-in Cedar account."]
  ];
  for(const [title,description] of notes){
    const item=h("details","","ch-faq");
    item.append(h("summary",title),h("p",description));policies.append(item);
  }
  const assistance=card(hub.pane,"Your account");
  const accountActions=h("div","","ch-actions");
  accountActions.append(button("Account email & password",hub.onAccount,"outline"),
    button("Contact support",hub.onSupport,"outline"),
    button("View privacy controls",()=>hub.show("privacy"),"outline"));
  assistance.append(accountActions);
  assistance.append(h("p","Account details and available benefits are refreshed from the server. Cedar does not provide an automatic password or payment service through chat messages.","ch-muted"));
}

import { getApiAuthHeaders } from "../auth/apiSession";

export type CoachPaymentProduct = {
  id:string;name:string;purpose:"credit_pack"|"daily_pass";planId:string|null;
  credits:number;priceMinor:number;currency:string;
};
type PaymentConfig = {
  products:CoachPaymentProduct[];
  manualEnabled:boolean;bachsEnabled:boolean;manualInstructions:string;
  manualBank:null|{bankName:string;accountName:string;accountNumber:string;transferNote:string};
};
type AdminPayment = {
  id:string;user_id:string;product_id:string;amount_minor_units:number;
  currency:string;receipt_reference:string|null;status:string;created_at:string;
};

/**
 * Optional payment panel. Everything is gated by the backend; no client-side
 * payment result can grant credits or change the tier.
 */
export function mountCoachPaymentControls(
  root:HTMLElement,
  onAccountChanged:()=>Promise<void>
) {
  const byId = (name:string) => root.querySelector<HTMLElement>("#"+name)!;
  const productsNode=byId("coach-product-list");
  const statusNode=byId("coach-payments-status");
  const adminNode=byId("coach-admin-panel");
  const adminToggle=byId("coach-admin-toggle") as HTMLButtonElement;
  let dead=false;
  const status=(message:string)=>{if (!dead) statusNode.textContent=message;};
  async function signedFetch(path:string, options:RequestInit={}) {
    const headers=await getApiAuthHeaders();
    if (!headers.Authorization) throw Error("Sign in to manage payments.");
    const response=await fetch(path,{...options,headers:{...headers,...(options.headers||{})}});
    const payload=await response.json();
    if (!response.ok) throw Error(payload?.error||"Payment request failed.");
    return payload;
  }
  const addPaymentHistory=()=>{
    const holder=document.createElement("section");
    holder.className="coach-my-payments";
    const head=document.createElement("div");
    head.className="coach-my-payments-head";
    const label=document.createElement("strong");
    label.textContent="My payment requests";
    const refresh=document.createElement("button");
    refresh.type="button";refresh.textContent="Refresh status";
    refresh.addEventListener("click",()=>{void refreshPayments();});
    head.append(label,refresh);
    const list=document.createElement("div");
    list.className="coach-my-payments-list";
    holder.append(head,list);
    const help=document.createElement("a");
    help.href="/?mode=support";
    help.textContent="Payment issue? Contact Cedar support";
    help.className="coach-payment-help";
    holder.append(help);
    productsNode.append(holder);
    void refreshPayments();
  };
  const refreshPayments=async()=>{
    const list=root.querySelector<HTMLElement>(".coach-my-payments-list");
    if(!list)return;
    list.replaceChildren();
    const loading=document.createElement("p");loading.textContent="Checking payments…";
    list.append(loading);
    try{
      const data=await signedFetch("/api/coach-payments") as {
        payments?:Array<{id:string;product_id:string|null;amount_minor_units:number;currency:string;
          purpose:string;status:string;provider:string;processed_at:string|null}>
      };
      if(dead||!list.isConnected)return;
      list.replaceChildren();
      if(!data.payments?.length){
        const empty=document.createElement("p");empty.textContent="No payments submitted yet.";
        list.append(empty);return;
      }
      for(const payment of data.payments){
        const row=document.createElement("div");row.className="coach-my-payment";
        const name=document.createElement("strong");
        name.textContent=(payment.product_id||payment.purpose)+" · "+payment.currency+
          " "+(payment.amount_minor_units/100).toFixed(2);
        const source=document.createElement("small");
        source.textContent=payment.provider==="manual"?"Manual transfer":"Bachs checkout";
        const state=document.createElement("span");
        state.className="coach-payment-state";state.dataset.status=payment.status;
        state.textContent=payment.status==="approved"&&payment.processed_at?"Approved · credited":
          payment.status==="verified"&&payment.processed_at?"Verified · credited":
          payment.status==="rejected"?"Rejected":
          payment.status==="pending"?"Awaiting admin review":payment.status;
        row.append(name,source,state);list.append(row);
      }
    }catch(error){
      if(dead||!list.isConnected)return;
      list.replaceChildren();
      const note=document.createElement("p");
      note.textContent=error instanceof Error?error.message:"Could not check payment status.";
      list.append(note);
    }
  };
  async function requestPurchase(product:CoachPaymentProduct, method:"manual"|"bachs", reference:string|null) {
    const payload={productId:product.id,method,receiptReference:reference};
    status("Submitting payment request…");
    try {
      const data=await signedFetch("/api/coach-payments",{
        method:"POST",body:JSON.stringify(payload)
      });
      if (method==="bachs" && typeof data.checkoutUrl==="string") {
        const url=new URL(data.checkoutUrl);
        if (!["sandbox-checkout.bachs.io","checkout.bachs.io"].includes(url.hostname) ||
            url.protocol!=="https:") throw Error("Unexpected payment link.");
        window.location.assign(data.checkoutUrl);
        return;
      }
      status("Request received. Credits remain unchanged until an administrator verifies the bank transfer.");
      await onAccountChanged();
      void refreshPayments();
    } catch(error) {
      status(error instanceof Error ? error.message : "Payment request failed.");
    }
  }

  const render=(state:PaymentConfig)=>{
    productsNode.replaceChildren();
    if (!state.products?.length || !(state.bachsEnabled || state.manualEnabled)) {
      const note=document.createElement("p");
      note.textContent="No paid passes or credit packs are on sale yet. Cedar Lite and local analysis remain accessible.";
      productsNode.append(note);
      addPaymentHistory();
      return;
    }
    if (state.manualEnabled && state.manualBank) {
      const details=document.createElement("section");
      details.className="coach-bank-details";
      const title=document.createElement("strong");
      title.textContent="Bank transfer details";
      const intro=document.createElement("p");
      intro.textContent="Transfer the exact price shown for your chosen product to the account below. Keep your bank transaction reference for manual review.";
      details.append(title,intro);
      const addField=(label:string,value:string)=>{
        const row=document.createElement("div");
        row.className="coach-bank-row";
        const key=document.createElement("small");key.textContent=label;
        const text=document.createElement("span");text.textContent=value;
        row.append(key,text);details.append(row);
      };
      addField("Bank",state.manualBank.bankName);
      addField("Account name",state.manualBank.accountName);
      addField("Account number",state.manualBank.accountNumber);
      const copy=document.createElement("button");
      copy.type="button";
      copy.className="coach-copy-account";
      copy.textContent="Copy account number";
      const number=state.manualBank.accountNumber;
      copy.addEventListener("click",()=>{
        void navigator.clipboard.writeText(number)
          .then(()=>status("Bank account number copied."))
          .catch(()=>status("Please select the displayed account number and copy it manually."));
      });
      details.append(copy);
      if(state.manualBank.transferNote){
        const note=document.createElement("p");
        note.className="coach-payment-instructions";
        note.textContent=state.manualBank.transferNote;
        details.append(note);
      }
      const warning=document.createElement("small");
      warning.textContent="Your credits or pass are issued only after Cedar verifies the incoming bank transfer. Do not send payment to any account shared through chat.";
      details.append(warning);
      productsNode.append(details);
    }
    for (const product of state.products.slice(0,8)) {
      const card=document.createElement("div");
      card.className="coach-product";
      const name=document.createElement("strong");
      name.textContent=product.name;
      const price=document.createElement("small");
      try { price.textContent=new Intl.NumberFormat("en-NG",{
        style:"currency",currency:product.currency
      }).format(product.priceMinor/100); } catch {
        price.textContent=product.currency+" "+(product.priceMinor/100).toFixed(2);
      }
      card.append(name,price);
      if (state.bachsEnabled) {
        const buy=document.createElement("button");
        buy.type="button"; buy.textContent="Pay with Bachs";
        buy.addEventListener("click",()=>{void requestPurchase(product,"bachs",null);});
        card.append(buy);
      }
      if (state.manualEnabled) {
        const label=document.createElement("label");
        label.textContent="Bank transaction reference";
        const input=document.createElement("input");
        input.maxLength=120;input.placeholder="Enter reference after transferring";
        const submit=document.createElement("button");
        submit.type="button";submit.textContent="Request manual review";
        submit.addEventListener("click",()=>{
          void requestPurchase(product,"manual",input.value.trim());
        });
        label.append(input);
        card.append(label,submit);
      }
      productsNode.append(card);
    }
    addPaymentHistory();
  };
  const listAdmin = async () => {
    const payload=await signedFetch("/api/coach-admin-payments");
    if (dead) return;
    adminNode.replaceChildren();
    const heading=document.createElement("p");
    heading.textContent="Review against actual bank records; screenshots alone are not proof.";
    adminNode.append(heading);
    const requests=(payload.requests||[]) as AdminPayment[];
    if (!requests.some(p=>p.status==="pending" || p.status==="approved")) {
      const empty=document.createElement("p");
      empty.textContent="No manual requests awaiting action.";
      adminNode.append(empty);
    }
    for (const payment of requests.filter(p=>p.status==="pending" || p.status==="approved").slice(0,25)) {
      const card=document.createElement("div");
      card.className="coach-admin-payment";
      const details=document.createElement("p");
      details.textContent=payment.product_id+" • "+payment.currency+" "+
        (payment.amount_minor_units/100).toFixed(2)+" • "+payment.status+
        " • Reference: "+(payment.receipt_reference||"none")+" • Account: "+payment.user_id;
      card.append(details);
      const note=document.createElement("textarea");
      note.rows=2;note.maxLength=400;
      note.placeholder="Bank verification evidence / reason for rejection";
      card.append(note);
      const actions=document.createElement("div");
      actions.className="coach-payment-actions";
      const statuses=payment.status==="pending"?["approve","reject"]:["retry"];
      for (const action of statuses) {
        const button=document.createElement("button");
        button.type="button";button.textContent=action==="approve"?"Approve":action==="reject"?"Reject":"Retry fulfilment";
        button.addEventListener("click",async()=>{
          button.disabled=true;
          try {
            await signedFetch("/api/coach-admin-payments",{
              method:"POST",body:JSON.stringify({paymentId:payment.id,action,note:note.value})
            });
            status("Payment review saved.");
            await listAdmin();
            await onAccountChanged();
          } catch(error) {
            status(error instanceof Error?error.message:"Unable to review payment.");
            button.disabled=false;
          }
        });
        actions.append(button);
      }
      card.append(actions);
      adminNode.append(card);
    }
  };
  // This probe reveals no administrative details to non-admin accounts.
  void signedFetch("/api/coach-admin-payments").then(()=>{
    if (dead) return;
    adminToggle.hidden=false;
  }).catch(()=>{});
  adminToggle.addEventListener("click",()=>{
    adminNode.hidden=!adminNode.hidden;
    if (!adminNode.hidden) void listAdmin().catch(()=>status("Cannot load payment approvals."));
  });
  return {render,dispose:()=>{dead=true;}};
}

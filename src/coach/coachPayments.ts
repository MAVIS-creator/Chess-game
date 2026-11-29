import { getApiAuthHeaders } from "../auth/apiSession";

export type CoachPaymentProduct = {
  id:string;name:string;purpose:"credit_pack"|"daily_pass";planId:string|null;
  credits:number;priceMinor:number;currency:string;
};
type PaymentConfig = {
  products:CoachPaymentProduct[];
  manualEnabled:boolean;bachsEnabled:boolean;manualInstructions:string;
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
  let config:PaymentConfig={products:[],manualEnabled:false,bachsEnabled:false,manualInstructions:""};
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
      status("Request received. Credits remain unchanged until you verify payment with the administrator.");
      await onAccountChanged();
    } catch(error) {
      status(error instanceof Error ? error.message : "Payment request failed.");
    }
  }

  const render=(state:PaymentConfig)=>{
    config=state;
    productsNode.replaceChildren();
    if (!state.products?.length || !(state.bachsEnabled || state.manualEnabled)) {
      const note=document.createElement("p");
      note.textContent="No paid passes or credit packs are on sale yet. Cedar Lite and local analysis remain accessible.";
      productsNode.append(note);
      return;
    }
    if (state.manualEnabled) {
      const instructions=document.createElement("p");
      instructions.className="coach-payment-instructions";
      instructions.textContent=state.manualInstructions ||
        "Verify the payment details from an administrator before sending money.";
      productsNode.append(instructions);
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

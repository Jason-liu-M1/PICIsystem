/* 演示数据快照：客户 / 历史单据示例，可在设置页清空后重新开始 */
window.PI_SEED_DATA = {
 "__savedAt": 1794208063465,
 "customers": [
  {
   "id": "cus_demo1",
   "name": "Acme Trading Ltd.",
   "contact": "John Smith",
   "email": "buyer@acme-example.com",
   "phone": "+1 555 0100",
   "address": "1200 Example Ave, Suite 300, Springfield, USA"
  },
  {
   "id": "cus_demo2",
   "name": "Nordic Home AB",
   "contact": "Erik Lund",
   "email": "order@nordichome-example.se",
   "phone": "+46 8 000 000",
   "address": "Storgatan 12, 111 22 Stockholm, Sweden"
  },
  {
   "id": "cus_demo3",
   "name": "Kato Sangyo Co., Ltd.",
   "contact": "Taro Kato",
   "email": "info@kato-example.jp",
   "phone": "+81 3 0000 0000",
   "address": "2-1-1 Example, Chiyoda-ku, Tokyo, Japan"
  }
 ],
 "pis": [
  {
   "id": "pi_demo01",
   "companyId": "co_hk",
   "docType": "PROFORMA",
   "customer": "Acme Trading Ltd.",
   "no": "202611091010",
   "date": "2026.11.09",
   "currency": "USD",
   "showCS": true,
   "showMC": false,
   "incoterm": "FOB",
   "leadtime": 30,
   "leadMode": "date",
   "leadDate": "2026-11-14",
   "taxOn": false,
   "taxPoint": 10,
   "sayTotal": false,
   "items": [
    {
     "po": "PO-1001",
     "model": "Laptop Sleeve 14 inch",
     "modelcode": "LS-14",
     "color": "Black",
     "size": "14in",
     "qty": 200,
     "price": 4.5
    },
    {
     "po": "PO-1001",
     "model": "Laptop Sleeve 15 inch",
     "modelcode": "LS-15",
     "color": "Gray",
     "size": "15in",
     "qty": 150,
     "price": 4.9
    }
   ],
   "remarkOn": true,
   "remark": "Please confirm the artwork before production.",
   "terms": [
    "Above price is FOB, w/o tax",
    "Leadtime : 30 days after deposit",
    "Payment term : 50% deposit;  50% balance before shipment.",
    "Packing : Customized Packing"
   ],
   "bankKey": "usd",
   "totalQty": 350,
   "totalAmount": 1635.0,
   "savedAt": "2026-11-09 10:00:00"
  },
  {
   "id": "pi_demo02",
   "companyId": "co_hk",
   "docType": "PROFORMA",
   "customer": "Nordic Home AB",
   "no": "202611091020",
   "date": "2026.11.09",
   "currency": "USD",
   "showCS": true,
   "showMC": false,
   "incoterm": "FOB",
   "leadtime": 30,
   "leadMode": "date",
   "leadDate": "2026-11-21",
   "taxOn": false,
   "taxPoint": 10,
   "sayTotal": false,
   "items": [
    {
     "po": "PO-2002",
     "model": "Silicone Keyboard Cover",
     "modelcode": "KC-13",
     "color": "Clear",
     "size": "13in",
     "qty": 500,
     "price": 1.2
    },
    {
     "po": "PO-2002",
     "model": "Silicone Keyboard Cover",
     "modelcode": "KC-14",
     "color": "Clear",
     "size": "14in",
     "qty": 300,
     "price": 1.35
    }
   ],
   "remarkOn": false,
   "remark": "",
   "terms": [
    "Above price is FOB, w/o tax",
    "Leadtime : 30 days after deposit",
    "Payment term : 50% deposit;  50% balance before shipment.",
    "Packing : Customized Packing"
   ],
   "bankKey": "usd",
   "totalQty": 800,
   "totalAmount": 1005.0,
   "savedAt": "2026-11-09 10:00:00"
  },
  {
   "id": "pi_demo03",
   "companyId": "co_hk",
   "docType": "COMMERCIAL",
   "customer": "Kato Sangyo Co., Ltd.",
   "no": "202611091030",
   "date": "2026.11.09",
   "currency": "USD",
   "showCS": true,
   "showMC": true,
   "incoterm": "FOB",
   "leadtime": 30,
   "leadMode": "date",
   "leadDate": "2026-12-05",
   "taxOn": false,
   "taxPoint": 10,
   "sayTotal": false,
   "items": [
    {
     "po": "PO-3003",
     "model": "Tablet Sleeve 11 inch",
     "modelcode": "TS-11",
     "color": "Navy",
     "size": "11in",
     "qty": 420,
     "price": 3.8
    }
   ],
   "remarkOn": false,
   "remark": "",
   "terms": [
    "Above price is FOB, w/o tax",
    "Leadtime : 30 days after deposit",
    "Payment term : 50% deposit;  50% balance before shipment.",
    "Packing : Customized Packing"
   ],
   "bankKey": "usd",
   "totalQty": 420,
   "totalAmount": 1596.0,
   "savedAt": "2026-11-09 10:00:00"
  },
  {
   "id": "pi_demo04",
   "companyId": "co_hk",
   "docType": "PROFORMA",
   "customer": "Acme Trading Ltd.",
   "no": "202611091040",
   "date": "2026.11.09",
   "currency": "USD",
   "showCS": false,
   "showMC": false,
   "incoterm": "FOB",
   "leadtime": 30,
   "leadMode": "days",
   "leadDate": "",
   "taxOn": false,
   "taxPoint": 10,
   "sayTotal": false,
   "items": [
    {
     "po": "PO-4004",
     "model": "Laptop Stand Aluminum",
     "modelcode": "STD-01",
     "color": "Silver",
     "size": "Universal",
     "qty": 80,
     "price": 12.5
    }
   ],
   "remarkOn": false,
   "remark": "",
   "terms": [
    "Above price is FOB, w/o tax",
    "Leadtime : 30 days after deposit",
    "Payment term : 50% deposit;  50% balance before shipment.",
    "Packing : Customized Packing"
   ],
   "bankKey": "usd",
   "totalQty": 80,
   "totalAmount": 1000.0,
   "savedAt": "2026-11-09 10:00:00"
  }
 ],
 "settings": {
  "wp": {
   "theme": "light",
   "avoid": true,
   "auto": false
  }
 }
};

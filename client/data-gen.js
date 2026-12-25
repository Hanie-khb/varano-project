'use strict';
/* =====================  SAMPLE DATA GENERATOR  =====================
   Used by (1) the offline demo build and (2) server/seed.js to fill the database.
   Everything here is fictional. Deterministic: same seed => same data. */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

function generateRaw(){
  const rnd=mulberry32(1405);
  const rr=(a,b)=>a+rnd()*(b-a);
  const pick=a=>a[Math.floor(rnd()*a.length)];
  function wpick(w){const t=sum(Object.values(w));let r=rnd()*t;for(const k in w){r-=w[k];if(r<=0)return k}return Object.keys(w)[0]}

  const categories=[
    {id:'digital',name:'دیجیتال',icon:'phone'},{id:'home',name:'خانه و آشپزخانه',icon:'coffee'},
    {id:'fashion',name:'مد و پوشاک',icon:'shirt'},{id:'sport',name:'ورزش و سفر',icon:'backpack'},
    {id:'beauty',name:'زیبایی و سلامت',icon:'cream'},{id:'books',name:'کتاب و لوازم‌التحریر',icon:'book'},
    {id:'kids',name:'کودک و اسباب‌بازی',icon:'toy'},{id:'auto',name:'ابزار و خودرو',icon:'drill'}];

  const shops=[
   {id:'s1',name:'تک‌نیو',tag:'لوازم دیجیتال و گجت',city:'تهران',since:1396,hue:172,size:1.0,dims:{quality:4.6,delivery:4.0,packaging:3.7,support:4.3,returns:4.4,price:4.4},ship:{cost:90000,free:3000000,days:2},policy:{ret:14,war:'گارانتی ۱۸ ماهه'},verified:.94,resp:.78,replyH:6},
   {id:'s2',name:'آوای دیجیتال',tag:'ارزان‌ترین گجت‌ها',city:'اصفهان',since:1398,hue:210,size:.8,dims:{quality:4.1,delivery:4.3,packaging:4.0,support:3.4,returns:3.6,price:4.7},ship:{cost:80000,free:5000000,days:2},policy:{ret:7,war:'گارانتی ۱۲ ماهه'},verified:.85,resp:.55,replyH:18},
   {id:'s3',name:'خانه‌آرا',tag:'لوازم خانه و آشپزخانه',city:'شیراز',since:1394,hue:28,size:.55,dims:{quality:4.5,delivery:3.8,packaging:4.6,support:4.5,returns:4.2,price:3.9},ship:{cost:110000,free:4000000,days:3},policy:{ret:14,war:'گارانتی ۲۴ ماهه'},verified:.96,resp:.91,replyH:3},
   {id:'s4',name:'مهرکالا',tag:'فروشگاه عمومی، ارسال همان‌روز',city:'تهران',since:1392,hue:348,size:1.5,dims:{quality:4.0,delivery:4.5,packaging:4.1,support:3.9,returns:4.0,price:4.1},ship:{cost:70000,free:2500000,days:1},policy:{ret:7,war:'گارانتی ۱۲ ماهه'},verified:.90,resp:.70,replyH:9},
   {id:'s5',name:'رنگین‌تن',tag:'مد و پوشاک',city:'تبریز',since:1397,hue:292,size:.6,dims:{quality:4.2,delivery:3.7,packaging:4.4,support:4.0,returns:4.7,price:4.0},ship:{cost:60000,free:2000000,days:3},policy:{ret:30,war:'ضمانت تعویض ۳۰ روزه'},verified:.92,resp:.85,replyH:4},
   {id:'s6',name:'ورزش پلاس',tag:'ورزش، کوه و سفر',city:'مشهد',since:1399,hue:140,size:.45,dims:{quality:4.4,delivery:4.1,packaging:4.2,support:4.6,returns:4.1,price:3.8},ship:{cost:85000,free:3500000,days:2},policy:{ret:14,war:'گارانتی ۱۲ ماهه'},verified:.95,resp:.93,replyH:2},
   {id:'s7',name:'نیلی استور',tag:'همه‌چیز با قیمت پایین',city:'کرج',since:1400,hue:225,size:.7,dims:{quality:3.6,delivery:3.4,packaging:3.5,support:3.1,returns:3.2,price:4.3},ship:{cost:50000,free:3000000,days:4},policy:{ret:3,war:'بدون گارانتی معتبر'},verified:.72,resp:.40,replyH:30},
   {id:'s8',name:'کتاب‌سرا',tag:'کتاب، لوازم‌التحریر و کتاب‌خوان',city:'تهران',since:1393,hue:55,size:.5,dims:{quality:4.5,delivery:4.2,packaging:4.6,support:4.4,returns:4.0,price:3.9},ship:{cost:60000,free:1500000,days:2},policy:{ret:7,war:'ضمانت اصالت کالا'},verified:.93,resp:.7,replyH:8},
   {id:'s9',name:'گلنار بیوتی',tag:'آرایشی، بهداشتی و عطر',city:'اصفهان',since:1397,hue:330,size:.65,dims:{quality:4.3,delivery:3.9,packaging:4.3,support:4.1,returns:3.8,price:4.1},ship:{cost:70000,free:2000000,days:2},policy:{ret:7,war:'تضمین اصالت'},verified:.9,resp:.6,replyH:10},
   {id:'s10',name:'کودک‌ستان',tag:'اسباب‌بازی و لوازم کودک',city:'شیراز',since:1395,hue:95,size:.5,dims:{quality:4.4,delivery:4.0,packaging:4.5,support:4.7,returns:4.3,price:3.8},ship:{cost:75000,free:2500000,days:3},policy:{ret:14,war:'گارانتی ۶ ماهه'},verified:.92,resp:.85,replyH:4},
   {id:'s11',name:'ابزار‌یار',tag:'ابزار و لوازم خودرو',city:'قم',since:1391,hue:20,size:.6,dims:{quality:4.0,delivery:3.6,packaging:3.5,support:3.5,returns:3.7,price:4.5},ship:{cost:120000,free:4000000,days:3},policy:{ret:7,war:'گارانتی ۱۲ ماهه'},verified:.85,resp:.45,replyH:18},
   {id:'s12',name:'پارس‌گجت',tag:'گجت و لوازم دیجیتال',city:'تهران',since:1396,hue:250,size:1.1,dims:{quality:4.2,delivery:4.4,packaging:3.9,support:3.7,returns:3.9,price:4.4},ship:{cost:80000,free:3000000,days:1},policy:{ret:7,war:'گارانتی ۱۸ ماهه'},verified:.9,resp:.55,replyH:9},
   {id:'s13',name:'سپیدخانه',tag:'لوازم خانه و کودک',city:'تبریز',since:1393,hue:65,size:.7,dims:{quality:4.2,delivery:3.9,packaging:4.2,support:4.2,returns:4.0,price:4.0},ship:{cost:90000,free:3500000,days:2},policy:{ret:10,war:'گارانتی ۱۲ ماهه'},verified:.91,resp:.7,replyH:7},
   {id:'s14',name:'گل‌بهار',tag:'پوشاک و زیبایی بانوان',city:'رشت',since:1398,hue:310,size:.55,dims:{quality:4.1,delivery:3.8,packaging:4.4,support:4.3,returns:4.5,price:3.9},ship:{cost:60000,free:1800000,days:3},policy:{ret:21,war:'ضمانت تعویض'},verified:.93,resp:.8,replyH:5},
  ];
  const PM={s1:.98,s2:.93,s3:1.03,s4:.99,s5:1.0,s6:1.04,s7:.92,s8:1.0,s9:.97,s10:1.02,s11:.96,s12:.95,s13:1.01,s14:1.03};
  const SH={};shops.forEach(s=>{s.pm=PM[s.id];SH[s.id]=s});

  const products=[
   {id:'p1',name:'گوشی هوشمند نووا P50 با حافظه ۲۵۶ گیگابایت',short:'نووا P50',brand:'نووا',cat:'digital',base:21900000,h:200,icon:'phone',specs:['۶٫۷ اینچ AMOLED','باتری ۵۰۰۰ mAh','دوربین ۵۰ مگاپیکسل'],shops:['s1','s2','s4']},
   {id:'p2',name:'گوشی هوشمند اورا لایت ۱۲۸ گیگابایت',short:'اورا لایت',brand:'اورا',cat:'digital',base:11400000,h:185,icon:'phone',specs:['۶٫۵ اینچ IPS','رم ۶ گیگ','شارژ سریع ۳۳ وات'],shops:['s1','s2','s4']},
   {id:'p3',name:'هدفون بی‌سیم اورا بادز با حذف نویز',short:'اورا بادز',brand:'اورا',cat:'digital',base:3850000,h:260,icon:'headphones',specs:['حذف نویز فعال','۳۰ ساعت شارژدهی','بلوتوث ۵٫۳'],shops:['s1','s2','s4']},
   {id:'p4',name:'اسپیکر قابل‌حمل ساندلی ضدآب',short:'ساندلی',brand:'ساندلی',cat:'digital',base:2150000,h:15,icon:'speaker',specs:['ضدآب IPX7','۱۲ ساعت پخش','اتصال دوگانه'],shops:['s1','s2','s4']},
   {id:'p5',name:'لپ‌تاپ اسکای‌بوک ۱۴ اینچ، رم ۱۶ گیگ',short:'اسکای‌بوک ۱۴',brand:'اسکای‌بوک',cat:'digital',base:48500000,h:220,icon:'laptop',specs:['۱۴ اینچ FHD','SSD ۵۱۲ گیگ','وزن ۱٫۳ کیلو'],shops:['s1','s2','s4']},
   {id:'p6',name:'ساعت هوشمند فیت‌لاین ۳',short:'فیت‌لاین ۳',brand:'فیت‌لاین',cat:'digital',base:5900000,h:160,icon:'watch',specs:['GPS داخلی','ضدآب ۵ اتمسفر','۱۴ روز باتری'],shops:['s1','s2','s4','s6']},
   {id:'p7',name:'قهوه‌ساز اسپرسو کافه‌پرو با آسیاب داخلی',short:'کافه‌پرو',brand:'کافه‌پرو',cat:'home',base:14200000,h:30,icon:'coffee',specs:['فشار ۱۵ بار','آسیاب سرامیکی','بخارساز شیر'],shops:['s3','s4','s7']},
   {id:'p8',name:'سرخ‌کن بدون روغن کریسپی ۵ لیتری',short:'کریسپی ۵ لیتری',brand:'کریسپی',cat:'home',base:6300000,h:12,icon:'fryer',specs:['۵ لیتر','۸ برنامه آماده','تایمر دیجیتال'],shops:['s3','s4','s7']},
   {id:'p9',name:'جاروبرقی رباتیک کلین‌مو با نقشه‌برداری',short:'کلین‌مو',brand:'کلین‌مو',cat:'home',base:17800000,h:190,icon:'vacuum',specs:['نقشه‌برداری لیزری','مکش ۴۰۰۰ پاسکال','اپلیکیشن موبایل'],shops:['s1','s3','s4','s7']},
   {id:'p10',name:'ست قابلمه گرانیتی ۸ پارچه',short:'ست قابلمه گرانیتی',brand:'گرانیکا',cat:'home',base:7450000,h:350,icon:'pot',specs:['پوشش گرانیتی','مناسب القایی','۸ پارچه'],shops:['s3','s4','s7']},
   {id:'p11',name:'کفش دویدن رن‌فلکس مدل ایر',short:'رن‌فلکس ایر',brand:'رن‌فلکس',cat:'fashion',base:4200000,h:15,icon:'shoe',specs:['زیره فوم سبک','توری تنفس‌پذیر','وزن ۲۴۰ گرم'],shops:['s4','s5','s6','s7']},
   {id:'p12',name:'پیراهن مردانه کتان ساده',short:'پیراهن کتان',brand:'رنگین‌تن',cat:'fashion',base:1350000,h:40,icon:'shirt',specs:['کتان ۱۰۰٪','رگولار فیت','۵ رنگ'],shops:['s4','s5','s7']},
   {id:'p13',name:'کیف دوشی چرم مصنوعی مدل سفر',short:'کیف دوشی',brand:'رنگین‌تن',cat:'fashion',base:1900000,h:325,icon:'bag',specs:['ضدخش','زیپ مخفی','بند قابل تنظیم'],shops:['s4','s5','s7']},
   {id:'p14',name:'کوله‌پشتی کوهنوردی ۴۰ لیتری',short:'کوله ۴۰ لیتری',brand:'آلپینو',cat:'sport',base:3300000,h:100,icon:'backpack',specs:['۴۰ لیتر','کاور بارانی','پشت تهویه‌دار'],shops:['s4','s5','s6','s7']},
   {id:'p15',name:'تشک یوگا ضدلغزش ۸ میلی‌متر',short:'تشک یوگا',brand:'زِن‌فیت',cat:'sport',base:980000,h:150,icon:'mat',specs:['ضخامت ۸ میلی‌متر','ضدلغزش','همراه کیف حمل'],shops:['s4','s6','s7']}
  ];
  /* second wave of catalogue: compact rows -> full product objects */
  const HUE={digital:215,home:30,fashion:330,sport:140,beauty:345,books:45,kids:95,auto:20};
  [
   ['p16','تلویزیون هوشمند ۵۰ اینچ 4K ویستا','ویستا ۵۰ اینچ','ویستا','digital',28900000,'tv',['۵۰ اینچ 4K','سیستم‌عامل هوشمند','HDR10'],['s1','s2','s4','s12']],
   ['p17','دوربین عکاسی بدون‌آینه لنزا M3 با لنز کیت','لنزا M3','لنزا','digital',41500000,'camera',['سنسور ۲۴ مگاپیکسل','فیلم 4K','لنز کیت'],['s1','s4','s12']],
   ['p18','کیبورد مکانیکی بی‌سیم کی‌وی ۷۵٪','کی‌وی ۷۵٪','کی‌وی','digital',3200000,'keyboard',['سوییچ قابل تعویض','بلوتوث و USB','نور RGB'],['s1','s2','s12']],
   ['p19','کنسول بازی دستی پلی‌مو ۲۵۶ گیگ','پلی‌مو','پلی‌مو','digital',12800000,'gamepad',['نمایشگر ۷ اینچ','باتری ۸ ساعته','حافظه ۲۵۶ گیگ'],['s2','s4','s12']],
   ['p20','پاوربانک ۲۰۰۰۰ میلی‌آمپر شارژ سریع انرژیکس','انرژیکس ۲۰۰۰۰','انرژیکس','digital',1650000,'bolt',['۲۰۰۰۰ mAh','شارژ سریع ۶۵ وات','۲ خروجی'],['s1','s2','s4','s7','s12']],
   ['p21','تبلت آرتا ۱۱ اینچ ۱۲۸ گیگابایت','آرتا ۱۱','آرتا','digital',15800000,'laptop',['۱۱ اینچ 2K','رم ۸ گیگ','۴ اسپیکر'],['s1','s2','s4','s12']],
   ['p22','اتو بخار ضدرسوب پرایما ۲۸۰۰ وات','اتو بخار پرایما','پرایما','home',2450000,'bolt',['۲۸۰۰ وات','کف سرامیکی','مخزن ۳۵۰ میل'],['s3','s4','s13','s7']],
   ['p23','مخلوط‌کن ۱۵۰۰ وات بلندرپرو','بلندرپرو','بلندرپرو','home',4900000,'pot',['۱۵۰۰ وات','پارچ ۲ لیتری','۶ تیغه'],['s3','s4','s13']],
   ['p24','چراغ مطالعه رومیزی هوشمند لومینا','لومینا','لومینا','home',1250000,'lamp',['۳ دمای رنگ','شارژی','کنترل لمسی'],['s3','s4','s13','s7']],
   ['p25','دستگاه تصفیه هوا پیورایر با فیلتر HEPA','پیورایر','پیورایر','home',9400000,'sparkle',['فیلتر HEPA','تا ۴۰ متر مربع','حالت شب'],['s3','s13','s4']],
   ['p26','کتری برقی استیل ۱٫۷ لیتری','کتری استیل','گرانیکا','home',1450000,'coffee',['۱٫۷ لیتر','قطع خودکار','بدنه استیل'],['s3','s4','s13','s7']],
   ['p27','ست ظروف سرو سرامیکی ۱۲ پارچه','ست سرو ۱۲ پارچه','خانه‌آرا','home',5200000,'pot',['سرامیک مرغوب','قابل شست‌وشو در ماشین','۱۲ پارچه'],['s3','s13']],
   ['p28','مانتو کتان تابستانه زنانه','مانتو کتان','رنگین‌تن','fashion',2350000,'shirt',['کتان نخی','۴ رنگ','سایز ۳۸ تا ۴۸'],['s5','s14','s4']],
   ['p29','شلوار جین راسته مردانه','جین راسته','دنیم‌لند','fashion',1750000,'shirt',['پنبه ۹۸٪','راسته','۶ سایز'],['s4','s5','s7','s14']],
   ['p30','کفش روزمره سبک واک‌مایت','واک‌مایت','واک‌مایت','fashion',3100000,'shoe',['زیره طبی','وزن ۲۸۰ گرم','ضدلغزش'],['s4','s5','s6','s7']],
   ['p31','عینک آفتابی پلاریزه UV400','عینک پلاریزه','سان‌ویو','fashion',1480000,'eye',['لنز پلاریزه','محافظ UV400','قاب سبک'],['s4','s5','s14']],
   ['p32','روسری نخی ساده','روسری نخی','گل‌بهار','fashion',690000,'shirt',['نخ ۱۰۰٪','۱۲ رنگ','۱۴۰×۱۴۰'],['s14','s5','s7']],
   ['p33','کرم مرطوب‌کننده آبرسان ۵۰ میلی‌لیتر','کرم آبرسان','نیلوفر','beauty',780000,'cream',['هیالورونیک اسید','بدون پارابن','۵۰ میلی‌لیتر'],['s9','s14','s4','s7']],
   ['p34','ادوپرفیوم زنانه گل‌های بهاری ۱۰۰ میلی‌لیتر','ادوپرفیوم بهاری','آرمان','beauty',3600000,'perfume',['رایحه گلی','ماندگاری ۸ ساعت','۱۰۰ میلی‌لیتر'],['s9','s14','s4']],
   ['p35','سشوار حرفه‌ای ۲۲۰۰ وات هیراپرو','هیراپرو','هیراپرو','beauty',2750000,'bolt',['۲۲۰۰ وات','یون‌دهنده','۳ حالت حرارت'],['s9','s4','s7','s14']],
   ['p36','ست مراقبت پوست ۴ مرحله‌ای','ست پوست ۴ مرحله','نیلوفر','beauty',2950000,'cream',['شوینده و تونر','سرم و کرم','برای پوست مختلط'],['s9','s14','s7']],
   ['p37','ریش‌تراش شارژی مردانه ضدآب','ریش‌تراش شارژی','شیوپرو','beauty',2100000,'bolt',['ضدآب','۶۰ دقیقه کارکرد','سه تیغه'],['s9','s4','s12','s7']],
   ['p38','رمان «شب‌های کتاب‌خانه» چاپ پنجم','شب‌های کتاب‌خانه','نشر نیلگون','books',320000,'book',['جلد شومیز','۳۴۴ صفحه','چاپ پنجم'],['s8','s4','s7']],
   ['p39','دفتر یادداشت چرمی A5 با کاغذ ضدحساسیت','دفتر چرمی A5','کاغذین','books',540000,'book',['جلد چرم مصنوعی','۲۰۰ برگ','بسته‌شو'],['s8','s4','s7']],
   ['p40','ست روان‌نویس ۱۲ رنگ','ست روان‌نویس ۱۲ رنگ','کاغذین','books',410000,'pen',['۱۲ رنگ','نوک ۰٫۵','جوهر ژلی'],['s8','s4','s7']],
   ['p41','کتاب‌خوان الکترونیک ۶ اینچ ریدیفای','ریدیفای ۶ اینچ','ریدیفای','books',9200000,'book',['صفحه E-Ink','نور گرم','باتری ۴ هفته'],['s8','s1','s12']],
   ['p42','ست بلوک ساختنی ۵۰۰ تکه','بلوک ۵۰۰ تکه','ساخت‌یار','kids',1150000,'toy',['۵۰۰ قطعه','بالای ۶ سال','جعبه نگهداری'],['s10','s4','s13','s7']],
   ['p43','ماشین کنترلی آفرود شارژی','ماشین کنترلی','ساخت‌یار','kids',1950000,'car',['برد ۵۰ متر','باتری ۲ عددی','چهارچرخ‌محرک'],['s10','s4','s7']],
   ['p44','عروسک پارچه‌ای ۳۰ سانتی‌متر','عروسک پارچه‌ای','کودک‌ستان','kids',480000,'toy',['الیاف ضدحساسیت','قابل شست‌وشو','۳۰ سانتی‌متر'],['s10','s13','s7']],
   ['p45','صندلی غذای کودک تاشو چندحالته','صندلی غذای کودک','نی‌نی‌پلاس','kids',3400000,'box',['قابل تنظیم','تاشو','کمربند ایمنی'],['s10','s13','s4']],
   ['p46','دریل شارژی ۱۸ ولت ابزارمکس با ۲ باتری','دریل شارژی ۱۸ ولت','ابزارمکس','auto',5600000,'drill',['۲ باتری','گشتاور ۵۰ نیوتن','کیف حمل'],['s11','s4','s7']],
   ['p47','جعبه ابزار ۱۰۸ تکه کروم‌وانادیوم','جعبه ابزار ۱۰۸ تکه','ابزارمکس','auto',3300000,'drill',['۱۰۸ قطعه','کروم‌وانادیوم','قفل‌دار'],['s11','s4','s7','s6']],
   ['p48','دوربین ثبت وقایع خودرو ۲K','دش‌کم ۲K','رانا‌ویژن','auto',3900000,'camera',['وضوح 2K','دید در شب','حسگر ضربه'],['s11','s12','s4']],
   ['p49','کمپرسور باد فندکی ۱۲ ولت','کمپرسور فندکی','رانا‌ویژن','auto',1650000,'car',['۱۲ ولت','نمایشگر فشار','قطع خودکار'],['s11','s7','s4']],
   ['p50','ست دمبل قابل تنظیم ۲۰ کیلویی','دمبل ۲۰ کیلو','زِن‌فیت','sport',2650000,'dumbbell',['۲۰ کیلوگرم','قابل تنظیم','پوشش ضدلغزش'],['s6','s4','s11']],
   ['p51','قمقمه حرارتی استیل ۱ لیتری','قمقمه ۱ لیتری','آلپینو','sport',890000,'bottle',['استیل ۳۰۴','۲۴ ساعت گرما','۱ لیتر'],['s6','s4','s7']]
  ].forEach(([id,name,short,brand,cat,base,icon,specs,sh])=>products.push({id,name,short,brand,cat,base,h:(HUE[cat]+Math.round(rr(-18,18))+360)%360,icon,specs,shops:sh}));

  /* offers + price history */
  let oid=1;
  products.forEach((p,pi)=>{
    p.offers=p.shops.map(sid=>{
      const s=SH[sid];
      const price=Math.round(p.base*s.pm*rr(.96,1.06)/(p.base<1000000?1000:10000))*(p.base<1000000?1000:10000);
      const ship=price>=s.ship.free?0:s.ship.cost;
      const days=clamp(s.ship.days+(rnd()<.3?1:0)-(rnd()<.25?1:0),1,7);
      return {id:oid++,shop:sid,price,ship,days,stock:rnd()<.18?'تنها '+(1+Math.floor(rnd()*4))+' عدد':'موجود'};
    });
    const minTotal=Math.min(...p.offers.map(o=>o.price+o.ship));
    const mode=['low','avg','high'][pi%3],ph=rr(0,6),raw=[];
    for(let i=0;i<90;i++){let f=1+.05*Math.sin(i/9+ph)+.02*Math.sin(i/3.1)+rr(-.014,.014)-.0004*(89-i);const t=Math.max(0,(i-84)/5);if(mode==='low')f*=1+.065*(1-t);else if(mode==='high')f*=1-.05*(1-t);raw.push(f)}
    if(mode==='low'){for(let i=85;i<90;i++)raw[i]*=.93}
    const hu=minTotal<1000000?1000:10000;p.hist=raw.map(f=>Math.round(minTotal*f/raw[89]/hu)*hu);p.hist[89]=minTotal;
  });

  /* reviews */
  const TEXT={
   quality:{p:['{p} دقیقاً مطابق توضیحات بود و کیفیتش عالیه.','کیفیت ساخت {p} از انتظارم بهتر بود.','اصالت کالا رو چک کردم، کاملاً اورجینال بود.','بعد از چند هفته استفاده هیچ مشکلی نداشتم، راضیم.'],n:['{p} با عکس‌ها فرق داشت و کیفیتش پایین‌تر از انتظار بود.','بعد از یک هفته یه ایراد فنی پیدا کرد.','مطمئن نیستم اصل باشه، پلمب مشکوک بود.','کیفیت ساخت قابل‌قبول نبود.']},
   delivery:{p:['ارسال خیلی سریع بود، فردای سفارش رسید.','زمان تحویل دقیقاً مطابق قول فروشگاه بود.','پیک مودب بود و بسته سروقت رسید.','سفارش رو همون روز تحویل پست دادن.'],n:['سه روز بیشتر از زمان اعلام‌شده طول کشید تا برسه.','بسته چند روز تو انبار موند و کسی جواب نمی‌داد.','تاریخ تحویل دو بار عوض شد.','ارسال خیلی دیر انجام شد و پیگیری سخت بود.']},
   packaging:{p:['بسته‌بندی محکم و تمیز بود.','همه چیز داخل فوم و کارتن امن رسید.','بسته‌بندی هدیه‌ای عالی داشت.'],n:['کارتن له‌شده رسید و بسته‌بندی ضعیف بود.','بسته‌بندی ساده بود و ترسیدم آسیب ببینه.','داخل بسته هیچ محافظی نبود.']},
   support:{p:['پشتیبانی سریع و محترمانه جواب داد.','برای مشکلم توی چند دقیقه راهنمایی شدم.','مشاور فروش خیلی توی انتخاب کمک کرد.'],n:['پشتیبانی دیر جواب می‌داد و مشکل حل‌نشده موند.','چندبار تماس گرفتم و کسی پاسخگو نبود.','برخورد پشتیبان بی‌حوصله بود.']},
   returns:{p:['مرجوعی بدون بحث پذیرفتن و پول سریع برگشت.','تعویض کالا خیلی راحت انجام شد.','کارت گارانتی کامل و معتبر بود.'],n:['برای مرجوع کردن کلی معطل شدم.','پول مرجوعی بعد از دو هفته هم برنگشت.','گارانتی ثبت‌نشده بود و پیگیری سخت بود.']},
   price:{p:['قیمتش نسبت به بقیه فروشگاه‌ها واقعاً بهتر بود.','با تخفیف و ارسال رایگان خیلی به‌صرفه شد.','قیمت منصفانه‌ای داشت.'],n:['قیمت نسبت به جاهای دیگه کمی بالاتر بود.','هزینه ارسال غیرمنتظره بود و قیمت نهایی بالا رفت.','قیمت بعد از ثبت سفارش تغییر کرد.']}
  };
  const FAKE=['عالی بود حتماً بخرید','بهترین فروشگاه، پنج ستاره!','خیلی خیلی عالی، ممنون','کیفیت عالی قیمت عالی ارسال عالی'];
  const FN=['علی','مریم','سارا','رضا','نگار','امیر','زهرا','حسین','نرگس','پویا','الهام','کیان','مهسا','بهزاد','آیدا','سامان','ندا','آرش','ترانه','فرهاد','شقایق','مهدی','پرستو','کامران'];
  const LI=['م','ک','ر','ص','ح','ن','ف','ب','ش','ج'];
  const QUIRK={'s1:p6:packaging':2.5,'s1:p3:delivery':3.1,'s1:p1:support':3.4,'s3:p9:quality':3.3,'s4:p5:support':3.2,'s6:p11:delivery':3.3};
  const TW={quality:.3,delivery:.25,packaging:.12,support:.12,returns:.09,price:.12};
  const reviews=[];let rid=1;
  shops.forEach(s=>{
    const N=s.id==='s1'?120:s.id==='s7'?60:Math.round(60+s.size*70),mine=products.filter(p=>p.shops.includes(s.id));
    for(let k=0;k<N;k++){
      const p=pick(mine),days=Math.floor(Math.pow(rnd(),1.2)*89),fake=rnd()<(1-s.verified)*.9;
      const r={id:'r'+(rid++),shop:s.id,prod:p.id,days,author:pick(FN)+' '+pick(LI)+'.',flag:false,flagWhy:'',verified:false,helpful:Math.floor(Math.pow(rnd(),3)*14),topics:[],text:'',rating:5,reply:null,replyH:0};
      if(fake){
        r.flag=true;r.days=Math.floor(rnd()*7);r.rating=rnd()<.9?5:1;r.text=pick(FAKE);
        r.flagWhy=pick(['چند نظر بسیار مشابه در یک روز','حساب کاربری تازه‌ساخت و بدون خرید','متن کلی و بدون اشاره به کالا']);
      }else{
        const nT=rnd()<.25?1:rnd()<.6?2:3,used=[];
        while(used.length<nT){const t=wpick(TW);if(!used.includes(t))used.push(t)}
        let pos=0;const parts=[];
        used.forEach(t=>{
          let d=QUIRK[s.id+':'+p.id+':'+t]??s.dims[t];
          if(s.id==='s1'&&r.days<30){if(t==='delivery')d=3.0;if(t==='packaging')d=Math.min(d,3.2)}
          const good=rnd()<clamp((d-1.6)/3.2,.05,.97);
          r.topics.push({t,pos:good});if(good)pos++;
          parts.push(pick(TEXT[t][good?'p':'n']).replace('{p}',p.short));
        });
        r.text=parts.join(' ');
        const ratio=pos/nT;
        r.rating=ratio===1?(rnd()<.78?5:4):ratio===0?(rnd()<.7?1:2):clamp(Math.round(1.2+3.8*ratio+rr(-.45,.45)),2,5);
        r.verified=rnd()<Math.min(.98,s.verified+.03);
        if(rnd()<s.resp*(r.rating<=3?1:.5)&&r.days>0){
          r.reply=r.rating<=3?pick(['از ناراحتی شما متأسفیم. موضوع به واحد مربوطه ارجاع شد و برای جبران با شما تماس می‌گیریم.','ممنون که نظرتان را نوشتید. پیگیری انجام شد و تیم پشتیبانی با شما در تماس خواهد بود.']):pick(['ممنون از اعتماد شما، خوشحالیم که راضی بودید.','سپاس از بازخورد خوبتان. منتظر خرید بعدی شما هستیم.']);
          r.replyH=Math.max(1,Math.round(s.replyH*rr(.5,1.6)));
        }
      }
      reviews.push(r);
    }
  });
  reviews.sort((a,b)=>a.days-b.days);
  {let c=0;reviews.filter(r=>r.shop==='s1'&&!r.flag&&r.rating<=3).forEach(r=>{if(c<5){r.reply=null;r.replyH=0;c++}})}

  const raw0={meta:{},categories,shops,products,reviews};

  /* synthetic analytics (needs derived scores, so run initData on a clone first) */
  initData(JSON.parse(JSON.stringify(raw0)));
  const metrics={};
  SHOPS.forEach(s=>{
    const score=shopScore(s,PRESETS.balanced.w),ctr=clamp(.036+(score-60)/900,.03,.075),conv=clamp(.026+(score-60)/2600,.02,.05);
    const mine=PRODUCTS.filter(p=>p.shops.includes(s.id));
    const aov=Math.round(mean(mine.map(p=>p.offers.find(o=>o.shop===s.id).price))*.82/10000)*10000;
    SH[s.id].aov=aov;
    const wk=[];
    for(let w=0;w<12;w++){
      let g=1+w*.012;if(s.id==='s1'&&w>=8)g*=1-(w-7)*.028;
      const imp=Math.round(14000*s.size*g*rr(.9,1.1)),clk=Math.round(imp*ctr*rr(.92,1.08)),ord=Math.round(clk*conv*rr(.9,1.1));
      wk.push({imp,clk,ord});
    }
    const heat=[...Array(7)].map((_,d)=>[...Array(12)].map((_,h)=>{const hh=h*2+1;let v=.15+.55*Math.exp(-Math.pow((hh-21)/3.2,2))+.3*Math.exp(-Math.pow((hh-13)/2.5,2));if(d>=5)v*=1.12;return Math.round(clamp(v*rr(.85,1.1),.05,1)*100)/100}));
    metrics[s.id]={wk,heat};
  });
  return {meta:{},categories,shops,products,reviews,metrics};
}

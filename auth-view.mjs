const errors={
 invalid:'البريد أو كلمة المرور غير صحيحة.',
 code:'رمز التحقق غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا عند الحاجة.',
 password:'اختر كلمة مرور من ١٢ إلى ١٢٨ حرفًا، ويفضل عبارة طويلة وفريدة.',
 mismatch:'كلمتا المرور غير متطابقتين.',
 rateSend:'انتظر دقيقة ونصف قبل إعادة الطلب. إذا كررت الطلب عدة مرات، جرّب بعد ساعة.',
 rateLogin:'محاولات كثيرة. جرّب بعد ١٥ دقيقة أو استعد كلمة المرور.',
 unavailable:'تعذّر إكمال الطلب الآن. جرّب لاحقًا.',
 reload:'افتح الصفحة مرة ثانية ليبدأ التحقق من جديد.'
};
const mail='<label for="email">البريد الإلكتروني</label><input id="email" name="email" type="email" inputmode="email" autocomplete="username" maxlength="160" required dir="ltr">';
const submit=(t)=>'<button class="button primary auth-btn" type="submit">'+t+'</button>';
const open=(action)=>'<form method="post" action="'+action+'">';
export function authView(mode,message='',ready=true){
 const reset=mode==='setup'||mode==='verify',verify=mode==='verify',logout=mode==='signout';
 const title=logout?'تسجيل الخروج':verify?'عيّن كلمة مرورك':reset?'تعيين أو استعادة كلمة المرور':'تسجيل الدخول';
 const copy=logout?'ستعود إلى شاشة الدخول. لا تتغيّر ملفاتك الأصلية.':verify?'أدخل الرمز الذي وصلك، ثم اختر كلمة مرور جديدة.':reset?'أرسل رمز تحقق إلى بريد حسابك المعتمد.':'ادخل ببريدك وكلمة مرور مرصد الذات.';
 const error=errors[message];
 const status=error?'<p class="auth-error" role="alert">'+error+'</p>':'';
 const code='<label for="code">رمز التحقق</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required dir="ltr">';
 const pw='<label for="password">كلمة المرور الجديدة</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required dir="ltr"><label for="confirm">تأكيد كلمة المرور</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required dir="ltr"><p class="auth-hint">١٢ حرفًا على الأقل. استخدم كلمة مختلفة عن بريدك ومواقعك الأخرى.</p>';
 let form;
 if(logout)form=open('/signout')+submit('تأكيد تسجيل الخروج')+'</form><a class="auth-link" href="/">الرجوع إلى المرصد</a>';
 else if(verify)form=open('/setup/password')+code+pw+submit('حفظ كلمة المرور والدخول')+'</form><a class="auth-link" href="/setup">إعادة طلب الرمز</a>';
 else if(reset)form=open('/setup')+mail+submit('إرسال رمز التحقق')+'</form><a class="auth-link" href="/login">الرجوع إلى تسجيل الدخول</a>';
 else form=open('/login')+mail+'<label for="password">كلمة المرور</label><input id="password" name="password" type="password" autocomplete="current-password" maxlength="128" required dir="ltr">'+submit('دخول')+'</form><a class="auth-link" href="/setup">'+(ready?'نسيت كلمة المرور؟':'عيّن كلمة المرور لأول مرة')+'</a>';
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#171c2c"><title>'+title+' | مرصد الذات</title><link rel="icon" href="/icon.webp"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=3"><link rel="manifest" href="/manifest.webmanifest?v=3"><meta name="apple-mobile-web-app-title" content="مرصد الذات"><link rel="stylesheet" href="/style.css"></head><body class="auth-page"><main class="auth-shell"><header class="auth-brand"><div class="auth-mark"><img src="/icon.webp" alt="" width="49" height="49"></div><div><p>مرصد الذات</p><span dir="ltr">ATHAT METRICS</span></div></header><section class="auth-card"><div class="eyebrow"><span></span> مساحة شخصية</div><h1>'+title+'</h1><p class="auth-copy">'+copy+'</p>'+form+status+'</section><p class="auth-footer">الدخول لحساب المالك المعتمد فقط.</p></main></body></html>';
}

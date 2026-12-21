<div dir="rtl">

# ZchutAI

אתר בעברית לאפליקציית זכויות והטבות בישראל: בדיקת זכאות ומילוי טפסים, ישירות בדפדפן. המסמכים ותשובות הבדיקה לא יוצאים מהמכשיר. רק רשימת ההמתנה והחשבונות (שם, אימייל, תחום וגיבוב הסיסמה) נשמרים בשרת, ב-Neon.

> זהו אב-טיפוס (MVP). המידע באתר אינו ייעוץ משפטי או מקצועי. יש לבדוק מול הגוף הרשמי לפני הגשה.

## מה יש באתר

| עמוד | תפקיד |
|---|---|
| `frontend/website/index.html` | עמוד שיווקי ורשימת המתנה (ההרשמה פעילה רק כשהשרת רץ) |
| `frontend/website/account.html` | הרשמה והתחברות (פעיל רק כשהשרת רץ) |
| `frontend/website/accessibility.html` | הצהרת נגישות (טיוטה, חסרים פרטי קשר) |
| `frontend/website/check.html` | בדיקת זכאות מהירה למשרתי מילואים |
| `frontend/website/apply.html` | אשף: בחירת מסלול, העלאת מסמכים, שאלות, זכאויות ומילוי טופס |
| `frontend/website/benefits.html` | הטבות מחברות פרטיות: עד 10 תוצאות לפי מה שיש לכם, והכנה למימוש |
| `frontend/website/students.html` | עמוד שיווקי לסטודנטים |
| `frontend/website/logos.html` | גיליון לוגואים |
| `frontend/website/tests.html` | בדיקות |

## איך זה עובד

1. **חילוץ:** קריאת טקסט מקובצי PDF (pdf.js) ומתמונות (Tesseract).
2. **שאלון:** שאלות סגורות על הפרטים החסרים.
3. **מנוע זכויות:** חוקים דטרמיניסטיים, ללא מודל שפה.
4. **מילוי טופס:** טופס 101 הרשמי מתמלא כ-PDF. בהטבות שמוגשות רק אונליין מוצגים הערכים להעתקה והוראות.
5. **ביקורת:** בדיקה חוזרת של ה-PDF וציון ביטחון.
6. **כספת:** שמירה מקומית מוצפנת (AES-256-GCM).

המערכת לא חותמת ולא מגישה. החתימה וההגשה נשארות בידי המשתמש.

## הרצה מקומית

אין צורך בהתקנה או בבנייה. מתיקיית הפרויקט מריצים:

</div>

```bash
/usr/bin/ruby -run -e httpd frontend/website --bind-address=127.0.0.1 --port=8765
```

<div dir="rtl">

ואז פותחים בדפדפן את `http://127.0.0.1:8765`. הספריות החיצוניות נטענות מ-CDN, ולכן צריך חיבור לאינטרנט.

הבדיקות נמצאות ב-`http://127.0.0.1:8765/tests.html`.

## הרצה עם רשימת ההמתנה (Neon)

נדרשים Node 22.20 ומעלה וה-CLI של Neon.

</div>

```bash
# backend (ממשק ה-API)
cd backend && npm install
neon link && neon env pull
npm run db:setup
npm run start:local   # http://localhost:3001

# frontend (האתר + proxy ל-API), בחלון נוסף
cd frontend && npm install
npm run build
BACKEND_URL=http://127.0.0.1:3001 npm start
```

<div dir="rtl">

ואז פותחים את `http://localhost:3000`. הפקודה `npm run test:e2e` בודקת את Postgres, את Auth, את Realtime ואת Object Storage מול השרת הרץ.

## נתונים ומקורות

המספרים נמצאים בקובצי JSON בתיקייה `frontend/website/data`, עם קישור למקור. חלקם ממקורות משניים ומסומנים כך.

## מסמכים

- [מסמך אפיון מוצר (PRD)](stitch_zchutai_product_requirements_document/zchutai_prd.md)
- [הנחיות לעבודה בפרויקט](CLAUDE.md)

</div>

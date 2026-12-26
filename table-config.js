/* إعدادات الترابيزات — المكان الوحيد اللي بيتغير منه رقم الترابيزات والتليفون والقناة */
window.TBL = {
  tables: 12,                                  // عدد ترابيزات المحل
  phone: "201093960624",                       // واتساب المحل (للرسالة البديلة بس)
  bus: "https://ntfy.hostux.net/tablia-tbl-4k7q2m9x",       // قناة التشغيل
  busTest: "https://ntfy.hostux.net/tablia-test-only-7k2", // قناة الاختبار (?env=test)
  // مرآة الطلبات على Supabase (المفتاح العام آمن في الصفحة — الصلاحيات في الداتابيز)
  supa: {
    url: "https://tgduunwipsiqzkpgiqba.supabase.co",
    key: "sb_publishable__trNksfS7sHHooCOvpdUgw_lfAFOulO"
  },
  cartKey: "almenu.cart.v1",                   // مفتاح سلة منيو لقمة
  brand: "لقمة",
  // كود ثابت لكل ترابيزة — لازم يطابق رقم الترابيزة، والاتنين لازم يبقوا في نفس الكود المطبوع
  codes: {
     1: "bzFS2L",
     2: "VLsFYp",
     3: "SsAce4",
     4: "cFRp22",
     5: "xNqNTb",
     6: "wYeNf3",
     7: "ApM4eR",
     8: "nUw98h",
     9: "kiUM8A",
    10: "gEDxXn",
    11: "VQj5HX",
    12: "zxVJY5"
  }
};

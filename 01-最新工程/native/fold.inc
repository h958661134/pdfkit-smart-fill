// v0.7.0: Traditional-to-Simplified folding for label matching. Only characters that appear in form wording are listed;
// anything else passes through unchanged. Used for matching only, never for text that gets written.
const wchar_t* const foldTrad=L"簽書碼號證請註區戶電話郵聯絡緊親屬關係與婚姻狀況個資產價值總計額費備選擇確認審專須經離異喪偶別學歷職業單位門樓層座數屋邨街道龍島連續聲明們務賬帳項點體運動時間進記錄員會愛稱幣種貸債險基現金積存車輛營業觀賞組織錢載權鐵銀鄉鎮環線網際繫繳納稅庫儲蓄類檔級僱傭薪補貼養護醫療殘視聽節輪癱傷禁嚴僅閱獲報當從為這對開發實義條約驗據設複雜邊華語讀寫團隊導訂屆讓應將於與裡麼麽歲兩個臨隨寧幾處辦許動報敘詳細遞交選準隨補歸還遷轉變須讓陸澳臺灣顧問題習藝術師範專業歷屆國籍屬戶冊遠鄰訪書簿紙筆墨籤標籤號銷銷戶執資訊聯合總額貳參陸壹";
const wchar_t* const foldSimp=L"签书码号证请注区户电话邮联络紧亲属关系与婚姻状况个资产价值总计额费备选择确认审专须经离异丧偶别学历职业单位门楼层座数屋邨街道龙岛连续声明们务账账项点体运动时间进记录员会爱称币种贷债险基现金积存车辆营业观赏组织钱载权铁银乡镇环线网际系缴纳税库储蓄类档级雇佣薪补贴养护医疗残视听节轮瘫伤禁严仅阅获报当从为这对开发实义条约验据设复杂边华语读写团队导订届让应将于与里么么岁两个临随宁几处办许动报叙详细递交选准随补归还迁转变须让陆澳台湾顾问题习艺术师范专业历届国籍属户册远邻访书簿纸笔墨签标签号销销户执资讯联合总额贰参陆壹";
wstring foldWide(wstring s){
    static const map<wchar_t,wchar_t> table=[]{
        map<wchar_t,wchar_t> m;wstring a=foldTrad,b=foldSimp;
        for(size_t i=0;i<min(a.size(),b.size());i++)if(!m.count(a[i]))m[a[i]]=b[i];
        return m;
    }();
    for(auto& c:s){
        auto it=table.find(c);if(it!=table.end())c=it->second;
        if(c==L'（')c=L'(';else if(c==L'）')c=L')';else if(c==L'，')c=L',';else if(c==L'：')c=L':';
    }
    return s;
}

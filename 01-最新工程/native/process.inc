void labGrid(Page& p, Document& doc, const J& q,J& edits){
    check(q.at("hash")=="41f7afc8e64967978f04d4c072637a74ab38ed79c7085c4f0222659978ce2f5f","仅限网格实验样张");
    int n=q.at("rows");string mode=q.at("mode");
    check(n>=2&&n<=4&&(mode=="merge"||mode=="split"||mode=="plain"),"行数或模式不支持");
    int removed=0;
    for(int i=FPDFPage_CountObjects(doc.p)-1;i>=0;i--){
        auto o=FPDFPage_GetObject(doc.p,i);
        if(FPDFPageObj_GetType(o)!=2)continue;
        auto b=bounds(o);
        if(b.l>58&&b.r<542&&b.b>578&&b.t<662){
            check(FPDFPage_RemoveObject(doc.p,o),"删除旧线失败");
            FPDFPageObj_Destroy(o);removed++;
        }
    }
    check(removed==8,"实验网格线不匹配");
    check(q.at("values").size()==n,"行数不匹配");
    for(int i=0;i<=n;i++){
        double top=660-80.*i/n,bot=top-80./n;
        strokeLine(doc.p,60,top,540,top);
        if(i==n)break;
        vector<int> xs={60,180,300,420,540};
        if(!i&&mode=="merge")xs.erase(xs.begin()+1);
        if(!i&&mode=="split")xs.insert(xs.begin()+1,120);
        auto& row=q.at("values").at(i);
        check(row.size()+1==xs.size(),"列数不匹配");
        for(int j=0;j<int(xs.size());j++){
            strokeLine(doc.p,xs[j],top,xs[j],bot);
            if(!j)continue;
            p.add({double(xs[j-1]),bot,double(xs[j]),top},"实验","lab");
            edits[p.fields.back()["id"].get<string>()]=row.at(j-1);
        }
    }
}
long long cents(string v){
    auto pos=v.find('.');
    if(pos==string::npos){pos=v.size();v+=".00";}
    check(pos>0&&pos<=7&&v.size()>pos+1&&v.size()<=pos+3,"数值范围或精度错误");
    v.erase(pos,1);if(v.size()==pos+1)v+="0";
    check(v.find_first_not_of("0123456789")==string::npos,"数值格式错误");return stoll(v);
}
#include "import.inc"
#include "probe.inc"
J process(J q,const Bytes& in){
    if(q.contains("probe")){
#ifndef PDFKIT_NO_MAIN
        if(q["probe"]=="benchmark")return benchmarkProbe(in,q.value("page",0),q.value("full",false));
#endif
        check(q["probe"]=="first"||q["probe"]=="full","未知探测模式");
        return probeForms(in,q.value("page",0),q["probe"]=="full");
    }
    if(q.value("imported",false))return importPDF(q,in);
    bool extra=q.contains("extra"),lab=q.value("lab",false),writing=lab||q.contains("edits")||q.value("fill",false);
    auto edits=q.value("edits",J::object());
    check(edits.is_object(),"编辑参数无效");
    Document doc(in);doc.init();
    int n=FPDF_GetPageCount(doc.d),seq=1,rows=0;
    vector<Page> pages;vector<Raster> before;
    string why,task;
    set<string> schema,ids;
    J fields=J::array(),targets=J::array(),requests=J::array(),mapping=J::array();
    set<string> keys;
    for(int i=0;i<n;i++){
        doc.page(i);pages.push_back(extract(doc,i));auto& p=pages.back();
        before.emplace_back(doc.p,doc.f);
        try{
            if(lab){labGrid(p,doc,q,edits);}
            else{
                safety(p);
                if(extra){
                    grid(p);
                    if(p.at(0,0).text=="序号"){
                        detail(p,q.at("records"),seq);
                        set<string> cols(p.columns.begin(),p.columns.end());
                        expect(!i||cols==schema,"续页列含义不一致","semantic");
                        schema=cols;
                    }else pairs(p);
                }else basic(p,q);
                expect(!p.fields.empty(),"无可确认的字段");
            }
            vector<Box> seen;
            for(auto& f:p.fields){
                auto b=box(f["rect"]);
                expect(b.l>=0&&b.b>=0&&b.r<=p.width&&b.t<=p.height&&b.l<b.r&&b.b<b.t&&
                    ids.insert(f["id"].get<string>()).second,"落点越界或标识重复","protected");
                for(auto t:seen)expect(!b.hits(t),"候选位置重叠","protected");
                seen.push_back(b);
                if(!lab)expect(p.inside(b).empty()&&blank(before.back(),b),"候选格含有已有内容或边线","protected");
                if(!extra&&!lab){
                    string key=f["key"];int row=f["row"];rows=max(rows,row);
                    auto k=key.find('.');
                    if(!row)f["example"]=q.at("data").at(key.substr(0,k)).at(key.substr(k+1));
                    else if(row<=int(q.at("data").at("records").size()))f["example"]=q["data"]["records"].at(row-1).at(key.substr(k+1));
                }
            }

        }catch(const Unresolved& u){
            if(why.empty()||u.task=="protected"){why=u.reason;task=u.task;}
        }
    }
    if(why.empty()&&extra&&seq>1&&q.at("records").size()>seq-1){why="记录超过整表容量";task="protected";}
    for(auto& p:pages){
        if(!why.empty()){
            for(auto& f:p.fields)p.lock(box(f["rect"]),"未放行");
            p.fields.clear();
        }
        for(auto& t:p.locks)targets.push_back(t);
        for(auto& f:p.fields){
            fields.push_back(f);
            J t=f;t.erase("example");t["writable"]=true;targets.push_back(t);
            string key=f["key"];
            if(!extra&&!lab&&keys.insert(key).second){
                requests.push_back({{"targetId","u"+to_string(keys.size())},{"label",f["label"]},{"section",f["section"]},{"writable",true}});
                mapping.push_back({{"label",f["label"]},{"section",f["section"]},{"approved",key},{"reason","C++ 分区、几何与白名单匹配"}});
            }
        }
    }
    if(!lab&&(writing||q.contains("probeCount")||q.contains("checkBlocked")))check(q.at("sourceHash")==q.at("hash"),"原件变化，请重新识别");
    if(q.value("checkBlocked",false)){
        check(!why.empty(),"该样张未触发保护");return {{"stopped",true},{"writes",J::array()},{"reason",why}};
    }
    if(q.contains("probeCount"))check(q.at("probeCount").get<int>()<=rows,"明细条数超出表格容量");
    J res={{"engine","PDFium + C++17"},{"llmCalls",0},{"sourceHash",q.at("hash")}};
    if(!writing){
        auto& p=pages[0];res["raw"]=p.raw;res["image"]=before[0].png();res["fields"]=fields;res["targets"]=targets;
        res["case"]=rows?"B":"A";res["blocked"]=why;res["mapping"]=mapping;
        res["geometry"]={{"rows",rows},{"headers",requests},{"rowAnchors",p.seq}};
        res["capacity"]={{"openSlots",fields.size()},{"completeRows",rows}};
        if(!task.empty()&&task!="protected"&&task!="review")res["needsModel"]=reviewPacket(pages,task,why,true);
        if(!requests.empty())res["modelRequest"]={{"version","p2.1"},{"task","semantic"},{"page",0},{"allowedKeys",keys},{"targets",requests}};
        if(extra)for(auto& a:pages){
            J evidence={{"glyphs",a.glyphs.size()},{"segments",a.lines.size()},{"parallel",a.parallel},{"maxPairs",a.maxPairs}};
            res["pages"].push_back({{"bounds",a.raw["bounds"]},{"image",a.index?before[a.index].png():res["image"].get<string>()},
                {"fields",a.fields},{"targets",a.locks},{"grid",a.grid},{"columns",a.columns},{"depth",a.depth},{"merged",a.merged},{"sequence",a.seq},{"evidence",evidence}});
        }
        return res;
    }
    check(why.empty(),why);
    J writes=J::array();wstring chars;map<int,map<string,long long>> ledger;
    for(auto& it:edits.items())check(ids.count(it.key()),"出现未授权的写入目标");
    for(auto f:fields){
        string id=f["id"],key=f["key"],s=q.value("fill",false)?f["example"].get<string>():edits.value(id,string());
        if(s.empty())continue;
        auto w=wide(s);
        check(!w.empty()&&w.size()<=100&&w.find_first_not_of(L" ")!=wstring::npos,"值为空或超长");
        for(auto c:w)check(c>=32&&(c<0xd800||c>0xdfff),"暂不支持控制符或补充平面字符");
        if(key=="person.age"||key=="other.age")check(digits(s)&&stoi(s)<=130,"年龄无效");
        if(key=="records[].qty"||key=="records[].price"||key=="records[].amount")ledger[f["row"].get<int>()][key.substr(10)]=cents(s);
        if(doc.f){
            double width=0;for(auto c:w)width+=c>127?12:7;
            auto b=box(f["rect"]);check(width<=b.r-b.l-4&&b.t-b.b>=14,"控件容量不足");
        }
        chars+=w;f["text"]=s;f.erase("example");writes.push_back(f);
    }
    for(auto& [row,m]:ledger)if(m.size()==3)check((m.at("qty")*m.at("price")+50)/100==m.at("amount"),"金额与数量、单价不符");
    check(lab||!writes.empty(),"没有可写数据");
    Bytes data;FPDF_FONT font=nullptr;
    if(!doc.f&&!chars.empty()){
        data=subset(chars);
        font=FPDFText_LoadFont(doc.d,data.data(),uint32_t(data.size()),FPDF_FONT_TRUETYPE,1);
        check(font,"无法嵌入中文字体");
    }
    for(auto& p:pages){
        if(!lab)doc.page(p.index);
        fillPage(doc,p,writes,font,lab?q:J::object());
    }
    auto bytes=doc.save();if(font)FPDFFont_Close(font);
    Document re(bytes);re.init();
    check((re.f!=nullptr)==(doc.f!=nullptr)&&FPDF_GetPageCount(re.d)==n,"副本页数不符");
    J checks={{"pdfiumDelta",{{"outsideChangedPixels",0}}},{"reopenedText",J::object()}};
    for(auto& p:pages){
        re.page(p.index);Raster after(re.p,re.f);
        verify(p,re,writes,before[p.index],after,checks,lab);
        res["images"].push_back(after.png());
        if(lab){
            auto a=extract(re,p.index);res["styles"]=a.raw["styles"];res["placed"]=writes;
            int rows=q.at("rows");
            for(int i=0;i<rows;i++){
                double y=660.-80.*(i+.5)/rows;set<int> xs;
                for(auto e:a.lines)if(abs(e.x-e.X)<.1&&min(e.y,e.Y)<y&&max(e.y,e.Y)>y&&e.x>=59&&e.x<=541)xs.insert(lround(e.x));
                check(xs.size()==q.at("values").at(i).size()+1,"重开网格线数不符");res["actual"].push_back(xs.size()-1);
            }
        }
    }
    res["image"]=res["images"][0];res["checks"]=checks;res["writes"]=writes;res["pdf"]=enc(bytes);return res;
}

// The fields of Studie+'s types in the order they are sent, as "name:kind.Class", see formats.ts. The names are ours,
// and only given to the fields that are used. Made with: npm run formats -- --update

export const KNOWN_FORMATS: Record<string, string> = {
  "dk.uddata.gwt.comm.shared.UDate/2314285719":
    "marker:s year:i month:i day:i hour:i minute:i second:i",
  "dk.uddata.gwt.comm.shared.user.RolleType/3581769507":
    "=MEDARBEJDER,ELEV,SUPPORT,SYSTEM",
  "dk.uddata.model.app.AppInstallationId/825572807":
    "i s s o.UDate o.AppPlatform",
  "dk.uddata.model.app.AppPlatform/924308091":
    "=iOS,Android",
  "dk.uddata.model.bruger.Elev/1380547595":
    "o o.UDate b o.Integer i i s o.Integer o b o.UDate s o.Integer s s o.UDate b s o.Integer o.AppInstallationId id:o.Integer s o lastName:s s o.UDate firstName:s s o.Integer o initials:s s o o o o o o.UDate role:o o.UDate o.UDate s s s s",
  "dk.uddata.model.bruger.Medarbejder/2058628006":
    "o i i s o.AppInstallationId id:o.Integer s o lastName:s s o.UDate firstName:s s o.Integer o initials:s s o o o o o o.UDate role:o o.UDate o.UDate s s s s",
  "dk.uddata.model.bruger.Skemaelev/1918340907":
    "o o o.Integer lastName:s o.Integer firstName:s id:o.Integer initials:s s",
  "dk.uddata.model.opgave.Aflevering/2377986334":
    "handedInAt:o.UDate feedback:o.AfleveringBedoemmelse o filesId:i student:o.Elev group:o.Gruppe b b id:o.Integer assignment:o.OpgaveElev status:o.AfleveringStatus b o",
  "dk.uddata.model.opgave.AfleveringBedoemmelse/2931321670":
    "filesId:i absence:o.Integer grade:s comment:s i at:o.UDate by:o",
  "dk.uddata.model.opgave.AfleveringStatus/3020807409":
    "=AABEN,LAAST,RETTET,AFVIST,AFVISTRETTET",
  "dk.uddata.model.opgave.BedoemmelsesForm/586280939":
    "=BIB,SYVTRIN,AF,MUNDTLIG,SKRIFTLIG,IB,INGEN",
  "dk.uddata.model.opgave.EdwordPlagiattjek$PlagiattjekState/2912447354":
    "=Queued,Processed,Error,Ready",
  "dk.uddata.model.opgave.EdwordPlagiattjek$SystemState/4141943264":
    "=NY,BEHANDLES,FAERDIG,FEJL,GENHENT,GENSEND",
  "dk.uddata.model.opgave.EdwordPlagiattjek/1443740913":
    "s s l o.EdwordPlagiattjek$PlagiattjekState o s l s s l s s o.EdwordPlagiattjek$SystemState l s",
  "dk.uddata.model.opgave.Gruppe/3875012373":
    "id:i invited:o members:o name:s assignmentId:i",
  "dk.uddata.model.opgave.OpgaveElev/3004648144":
    "deadline:o.UDate i className:s evaluation:o.BedoemmelsesForm description:s studentTime:d timePool:d opensAt:o.UDate closesAt:o.UDate id:i teacher:o filesId:i i subject:s isGroup:b title:s unit:o.UndervisningsforloebResume o.Integer o.Integer b",
  "dk.uddata.model.opgave.PersGruppeStatus/2373707534":
    "b group:o.Gruppe b invitations:o i",
  "dk.uddata.model.opgave.UrkundPlagiattjek$UDDATA_STATE/3364888357":
    "=NY,BEHANDLES,KLAR,SKIP,ERROR,REJECTED,TIMEOUT",
  "dk.uddata.model.opgave.UrkundPlagiattjek/1131744424":
    "s s s o.Integer o.Date o.Integer i o.Date i s s o o.UrkundPlagiattjek$UDDATA_STATE s i s s o.Integer s s",
  "dk.uddata.model.ressourcer.Ressource$Type/2909541113":
    "=FIL,TEKST,LINK",
  "dk.uddata.model.ressourcer.Ressource/2690046949":
    "i name:s id:i s kind:o.Ressource$Type",
  "dk.uddata.model.ressourcer.RessourceKey/785242658":
    "id:i kind:o.RessourceObjektType",
  "dk.uddata.model.ressourcer.RessourceObjektType/3745084519":
    "=NULL,DEPOT,RUM,UNFO,SAMTALE,OPGA,OPGA_AFL,OPGA_RETTET,ELEVNOTE,CHILD_CONTAINER,RESSOURCE,FILE_HASH,SKEMANOTE,ALUDVA",
  "dk.uddata.model.ressourcer.RessourceUpload/2657137291":
    "headers:o parts:i partSize:l url:s i uploadId:s",
  "dk.uddata.model.skema.Aarstyp$AarsagsType/1185577946":
    "=SYGEMELDING,FRITAGELSE,FRI_MINUS_AUB,ANDEN_AARSAG,IKKE_GODKENDT,UDEBLIVELSE",
  "dk.uddata.model.skema.Aarstyp$AmuKode/1890370738":
    "=J,G,K,EJ_ANGIVET",
  "dk.uddata.model.skema.Aarstyp$Status/2076508582":
    "=CENTRAL,SENDT,FEJL_AARSTYP_ID_FINDES_IKKE,FEJL_OPRET,FEJL_RET,FEJL_SLET,OK_OPRETTET,OK_RETTET,OK_SLETTET",
  "dk.uddata.model.skema.Aarstyp/3436335387":
    "kind:o.Aarstyp$AarsagsType id:o.Integer usableBy:i o.Aarstyp$AmuKode name:s inactive:b o.Aarstyp$Status",
  "dk.uddata.model.skema.Frareg$Status/15407941":
    "=CENTRAL,SENDT,FEJL_FRAREG_ID_FINDES_IKKE,FEJL_OPRET,FEJL_RET,FEJL_SLET,OK_OPRETTET,OK_RETTET,OK_SLETTET",
  "dk.uddata.model.skema.Frareg/1291651799":
    "i i i o.Frareg$Status",
  "dk.uddata.model.skema.Frava$Status/90299290":
    "=CENTRAL,SENDT_TIL_OPRET,SENDT_TIL_SLET,FEJL_FRAVA_ID_FINDES_IKKE,FEJL_AARSTYP_FINDES_IKKE,FEJL_AARSTYP_IKKE_TILLADT,FEJL_IKKE_EGEN_AARSAG,FEJL_TIDER,FEJL_OPTAGET,FEJL_OPRET,FEJL_SLET,FEJL_STATUS_KODE,OK_OPRETTET,OK_RETTET,OK_SLETTET",
  "dk.uddata.model.skema.Frava/3783712898":
    "type:o.Integer id:i student:o.Integer changedAt:o.UDate f5:s f6:s to:o.UDate from:o.UDate status:o.Frava$Status text:s",
  "dk.uddata.model.skema.Fraver$Status/768439696":
    "=CENTRAL,SENDT,FEJL_FRAVS_ID_FINDES_IKKE,FEJL_ELEVSKEM_ID_FINDES_IKKE,FEJL_FRAVS_FINDES,FEJL_AKPL_FINDES_IKKE,FEJL_FRAVK,FEJL_B242_AFSENDT,FEJL_MINUTANTAL,FEJL_W031,FEJL_OPRET,FEJL_RET,FEJL_SLET,OK_OPRETTET,OK_RETTET,OK_SLETTET",
  "dk.uddata.model.skema.Fraver/3718962541":
    "o.UDate i i o.Integer o.Integer i s s i o.Fraver$Status",
  "dk.uddata.model.skema.Fravk$FravkStatus/1669850998":
    "=UDEBLEVET,FRAVER,OPTAGET,FORSENT",
  "dk.uddata.model.skema.Fravk/3596276343":
    "s s s o.Fravk$FravkStatus o.Integer",
  "dk.uddata.model.skema.LokaSkemaData/1908662205":
    "o.UDate o o o.UDate o o",
  "dk.uddata.model.skema.Lokale/3466764136":
    "o.UDate s b id:i s description:s name:s s o.UDate s s",
  "dk.uddata.model.skema.MedaSkemaData/1409680676":
    "o o o.UDate o o o o o.UDate o o o o o i i o o o",
  "dk.uddata.model.skema.PersSkemaData/2623342155":
    "reasonTypes:o o.UDate o o o absences:o o o i i i i i o b i i o.UDate students:o o o o",
  "dk.uddata.model.skema.SkemaBegivenhed$AktiviteterISkema/325282588":
    "i i s name:s i",
  "dk.uddata.model.skema.SkemaBegivenhed$LokalerISkema/28120404":
    "i name:s i",
  "dk.uddata.model.skema.SkemaBegivenhed$MedarbejderISkema/527938099":
    "i name:s i o.Integer",
  "dk.uddata.model.skema.SkemaBegivenhed$Status/3512799574":
    "=CENTRAL,SENDT,FLYT,FEJL_MEDA_SPECIALSKEMALAGT,FEJL_HJPAKT_MANGLER,FEJL_ANFO_MANGLER,FEJL_ANFO_PERIODE,FEJL_AKTI_MANGLER,FEJL_SKOLEDAG_MANGLER,FEJL_IKKE_FRA_UDDATAPLUS,FEJL_OPRET,FEJL_RET,FEJL_SLET,FLYT_FEJL_PERIODE,FLYT_FEJL_PLANLEGGER,FLYT_FEJL_IKKE_LAERER,FLYT_FEJL_IKKE_ET_HOLD_I_SKEMA,BYT_FEJL_IKKE_SAMME_HOLD_I_SKEMA,FLYT_FEJL_MEDARBERJDER_SKEMALAGT,FLYT_FEJL_LOKALE_SKEMALAGT,AFLYS_FEJL_IKKE_TILLADT,AFLYS_FEJL,OK_OPRETTET,OK_RETTET,OK_SLETTET,OK_AFLYST",
  "dk.uddata.model.skema.SkemaBegivenhed/531356383":
    "o.Integer s o.UDate o.SkemaNote2 groups:o remark:s bookingType:s b i o.Integer o i o.Integer b o o.SkemaTools$FravaStatus i o.Fraver i subject:s b index:i rooms:o b teachers:o b level:s o.Integer s b s b o.SkemaTools$RegModel o.SkemaTools$RegStatus eventId:o.Integer o.Integer s end:o.UDate start:o.UDate o.SkemaBegivenhed$Status i b",
  "dk.uddata.model.skema.SkemaTools$FravaStatus/3966334960":
    "=FRI_MINUS_AUB,FRITAGET,SYGDOM,ANDEN_AARSAG,IKKE_GODKENDT,INGEN_AARSAG",
  "dk.uddata.model.skema.SkemaTools$RegModel/3858839897":
    "=EFTERU,UDDATA,UKENDT",
  "dk.uddata.model.skema.SkemaTools$RegStatus/2451966260":
    "=KORT,IVAK,INTET_H,INGEN_L,OVRIG_AKTIVITET,UGEBAS,KUN_STJERNE_MEDA,IKKE_HER,REG_OK,DEL_REG,REG_MLG,EJ_REG,MULTI_SKEMA,BOOKING_UDEN_MODEPLIGT,BOOKING_UDEN_ELEVER,SENERE,INTET_IKON",
  "dk.uddata.model.skema.SkemaUvfo/294221304":
    "i o.UDate o.UDate s i o.UDate s i i i i o.UDate o.UDate",
  "dk.uddata.model.skemanoter.SkemaNote2/3654740673":
    "o.Integer i s i b homeworkHtml:s homework:s noteHtml:s note:s o.Integer s o.Integer o.UDate o.Integer i i s",
  "dk.uddata.model.undervisningsplan.UndervisningsforloebResume/2641461256":
    "title:s o.Integer o.Integer",
};

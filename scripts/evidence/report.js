import process from "node:process";
import { readEvidenceDatabase, databaseSummary, exportEvidence, toCsv } from "./database.js";
import {readSourceRoleReviews,archivedSourceRegistry} from "./sourceRegistry.js";
import {readRechecks} from "./rechecks.js";
import {readResidualReviews} from "./integratedEvidenceAudit.js";
import {reviewHistoryIndex,unifiedEventHistory,unifiedSourceHistory,exportLaterHistory} from "./unifiedHistory.js";
import {readMetadataHistory,metadataHistorySummary,attachMetadataHistory} from "./metadataHistory.js";
import {readGapReviews,summarizeGapReviews,eventGapReviews,sourceGapReviews} from "./metadataGapReviews.js";
import {readHistorical2026,historical2026Event,historical2026Source} from "./historical2026History.js";
import {readPublishedHistory,publishedEventHistory,publishedSourceHistory,publishedHistoryExport} from "./publishedHistory.js";
const root=process.cwd(),db=readEvidenceDatabase(root);
const [flag,arg]=process.argv.slice(2);
const later=()=>reviewHistoryIndex(readRechecks(root),readResidualReviews(root));
if (!flag) console.log(JSON.stringify(databaseSummary(db),null,2));
else if (flag==="--metadata-audit") {
 const summary=metadataHistorySummary(readMetadataHistory(root));
 console.log(JSON.stringify({...summary,gapReview:summarizeGapReviews(summary.gaps,readGapReviews(root))},null,2));
}
else if ((flag==="--event"||flag==="--source")&&arg) {
  const historical=flag==="--event"?unifiedEventHistory(db,later(),arg):unifiedSourceHistory(archivedSourceRegistry(db,readSourceRoleReviews(root)),later(),arg);
  const history=attachMetadataHistory(historical,readMetadataHistory(root),flag==="--event"?{eventKey:arg}:{source:arg});
  const reviews=readGapReviews(root);
  const gapReviews=flag==="--event"?eventGapReviews(reviews,[arg,historical?.production?.id,...(historical?.candidate?.productionIds??[])].filter(Boolean)):sourceGapReviews(reviews,arg);
  const historical2026=flag==="--event"?historical2026Event(readHistorical2026(root),arg):historical2026Source(readHistorical2026(root),arg);
  const published=readPublishedHistory(root);
  const published2027=flag==="--event"?publishedEventHistory(published,[arg,historical?.production?.id,...(historical?.candidate?.productionIds??[])].filter(Boolean)):publishedSourceHistory(published,arg);
  const result=history||gapReviews.length||historical2026||published2027?{...(history??{}),metadataGapReviews:gapReviews,...(historical2026?{historical2026}:{}),...(published2027?{published2027}:{})}:null;
  if(!result) { console.error("Unknown event, candidate or source: "+arg);process.exitCode=1; }
  else console.log(JSON.stringify(result,null,2));
} else if (flag==="--csv"&&arg) process.stdout.write(toCsv(exportEvidence(db,arg)));
else if (flag==="--later-csv"&&arg) process.stdout.write(toCsv(exportLaterHistory(later(),arg)));
else if (flag==="--published-csv"&&arg) process.stdout.write(toCsv(publishedHistoryExport(readPublishedHistory(root),arg)));
else { console.error("Usage: node scripts/evidence/report.js [--metadata-audit | --event KEY | --source URL | --csv coverage|occurrences|rules|sources|observations|claims|decisions | --later-csv observations|reviews|source-links | --published-csv claims|outstanding|observations|source-links]");process.exitCode=1; }

#!/usr/bin/env Rscript
# Run from the GeneVenn checkout with its Node dependencies installed:
# Rscript --vanilla worked-example/step2/prepare.R [optional GEO cache directory]
# R 4.6.1, Bioconductor 3.23. Install the pinned packages below plus DBI,
# RSQLite and jsonlite in an analysis library before running this script.
# Only the manifest, three up lists and shared universe are written alongside it.
# The optional cache holds only inputs. Raw CEL files are unpacked into tempdir().
#
# Fixed before fitting: paired participants at the specified two times only.
# Within each study, RMA selected arrays together. Keep main ST transcript
# clusters or non-control U219 probe sets with a single current Entrez Gene ID.
# Average all retained log2 features per gene per sample, with equal weight.
# No feature selection by fold change, P, direction, or treatment labels.
# Eligibility = complete, finite, nonconstant gene expression. No extra intensity
# threshold or outcome-dependent exclusions. Fit on the common eligible genes.
# Use limma's two-sided moderated P, BH across this universe in each study,
# then BH <= 0.05 AND log2(recovery/baseline) >= log2(1.5). No rounding.
#
# Timing sources: https://pmc.ncbi.nlm.nih.gov/articles/PMC6812755/ Fig 6 and Methods,
# https://doi.org/10.1007/s00125-015-3584-x and GEO series/sample records,
# https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE250122 (PMID 38474128).
# GSE126296 sample titles say 220 min and source names say 240 min.
# The paper and GEO design specify 2 h 20 min = 140 min after sprint 3.
# GSE250122 baseline is 24 h before the bout. +3h denotes recovery after
# the 60-minute ride, confirmed in time point, description and series design.

options(timeout = 900, digits = 15)
out <- "worked-example/step2"
args <- commandArgs(trailingOnly = TRUE)
cache <- if (length(args)) args[1] else tempdir()
if (!dir.exists(cache)) dir.create(cache, recursive = TRUE)
stopifnot(dir.exists(out), file.exists("src/utils/stats.ts"))
pinned <- c(oligo="1.76.0", limma="3.68.5", preprocessCore="1.74.0",
            pd.hugene.1.0.st.v1="3.14.1", pd.hg.u219="3.12.0",
            hugene10sttranscriptcluster.db="8.8.0", hgu219.db="3.2.3",
            org.Hs.eg.db="3.23.1", AnnotationDbi="1.74.0")
for (p in names(pinned)) {
  if (as.character(packageVersion(p)) != pinned[[p]]) stop("Required: ",p," ",pinned[[p]])
}
suppressPackageStartupMessages({
  library(oligo)
  library(pd.hugene.1.0.st.v1)
  library(pd.hg.u219)
  library(hugene10sttranscriptcluster.db)
  library(hgu219.db)
  library(org.Hs.eg.db)
})
ids <- c("GSE126296", "GSE59363", "GSE250122")
checks <- rbind(
  c("4be5be02d1e98e85b3965ae10e6f5075","b141d26cb07468f0bbd08447b58548b1"),
  c("5c9cb6da9aafe3b0c08014b66e327a8c","1956d00d8f108f06e58a48d654b96a1b"),
  c("2524994bff9b1ed21818bee3fed25022","acd69d0e8ecf71b60ebb4336c84b9fde"))
geo <- function(i, raw=FALSE) {
  id <- ids[i]
  path <- if (raw) paste0("suppl/",id,"_RAW.tar") else paste0("matrix/",id,"_series_matrix.txt.gz")
  dest <- file.path(cache,basename(path))
  url <- paste0("https://ftp.ncbi.nlm.nih.gov/geo/series/", sub("...$","nnn",id),"/",id,"/",path)
  if (!file.exists(dest)) download.file(url,dest,mode="wb")
  if (tools::md5sum(dest) != checks[i,1L+raw]) stop("Check updated GEO file: ",url)
  dest
}

# Parse the original GEO fields and join by subject, never by matrix position.
manifest <- function(i) {
  con <- gzfile(geo(i), "rt")
  on.exit(close(con))
  hdr <- readLines(con, n=100L, warn=FALSE)
  getfield <- function(label, pattern="") {
    lines <- hdr[startsWith(hdr,paste0("!Sample_",label,"\t"))]
    line <- grep(pattern,lines,value=TRUE)
    stopifnot(length(line)==1)
    gsub('^"|"$','',strsplit(line,"\t",fixed=TRUE)[[1]][-1])
  }
  ch <- function(prefix) sub("^[^:]+: ","",getfield("characteristics_ch1",prefix))
  title <- getfield("title")
  gsm <- getfield("geo_accession")
  src <- getfield("source_name_ch1")
  platform <- getfield("platform_id")
  cel <- basename(getfield("supplementary_file","CEL.gz"))
  stopifnot(all(startsWith(cel,paste0(gsm,"_"))), !anyDuplicated(gsm))
  if (i==1) {
    subject <- ch("individual: ")
    time <- ch("time: ")
    pre <- time=="pre-exercise"
    post <- time=="post-exercise"
    stopifnot(all(grepl("220 *min",title[post])),all(grepl("240 min",src[post])))
    expected <- paste0("S",1:14)
    note <- "GEO title 220 min and source 240 min conflict with design and paper. Use 140 min after sprint 3."
    baseline <- "Before first sprint"
    cohort <- "Sprint"
  } else if (i==2) {
    subject <- sub(".*_rep","NGT",title)
    pre <- grepl("_NGT_0min_rep",title)
    post <- grepl("_NGT_recovery_rep",title)
    expected <- paste0("NGT",1:7)
    note <- "NGT only. Replicate number, donor characteristics and CEL suffix matched."
    baseline <- "Immediately before cycling"
    cohort <- "Normal glucose tolerance"
  } else {
    subject <- sub(".*_","",title)
    sed <- ch("training status: ")=="untrained" & grepl("_untrained_SED[1-8]$",title)
    pre <- sed & ch("time point: ")=="baseline"
    post <- sed & ch("time point: ")=="+3h"
    stopifnot(all(startsWith(title[pre],"Muscle_baseline_")),
              all(startsWith(title[post],"Muscle_+3h_")),
              all(grepl("3 hours",getfield("description","Gene expression data")[post])))
    expected <- paste0("SED",1:8)
    note <- "Untrained only. GEO time point +3h follows a 60-minute bout. Exclude +30min."
    baseline <- "24 hours before cycling"
    cohort <- "Sedentary untrained"
  }
  stopifnot(all(platform==c("GPL6244","GPL6244","GPL13667")[i]))
  pair <- function(keep) {
    ix <- which(keep)
    stopifnot(!anyDuplicated(subject[ix]),setequal(subject[ix],expected))
    ix[match(expected, subject[ix])]
  }
  a <- pair(pre)
  b <- pair(post)
  stopifnot(identical(subject[a],subject[b]),!any(a %in% b))
  if (i==2) {
    for (key in c("age: ","height ","weight ","bmi: ")) {
      v <- ch(key)
      stopifnot(identical(v[a],v[b]))
    }
    stopifnot(identical(sub(".*_0_","",cel[a]),sub(".*_rec_","",cel[b])))
  }
  if (i==3) {
    stopifnot(identical(gsm[a],paste0("GSM",c(7974155,7974164,7974167,7974176,7974179,7974191,7974197,7974200))),
              identical(gsm[b],paste0("GSM",c(7974157,7974166,7974169,7974178,7974181,7974193,7974199,7974202))))
  }
  ix <- as.vector(rbind(a,b))
  data.frame(study=ids[i],platform=platform[ix],cohort=cohort,participant=subject[ix],
             condition=rep(c("baseline","recovery"),length(a)),GSM=gsm[ix],CEL=cel[ix],
             timing=rep(c(baseline,paste(c(140,180,180)[i],"min after exercise")),length(a)),
             geo_title=title[ix],geo_source=src[ix],notes=note,
             source_url=paste0("https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=",gsm[ix]))
}
samples <- lapply(1:3,manifest)
allSamples <- do.call(rbind,samples)
stopifnot(nrow(allSamples)==58,!anyDuplicated(allSamples$GSM))
write.table(allSamples,file.path(out,"sample_manifest.tsv"),sep="\t",quote=FALSE,row.names=FALSE)
print(samples[[3]][,c("participant","condition","GSM","geo_title")],row.names=FALSE)

# Explicitly exclude controls and normalization features before gene mapping.
stMain <- as.character(DBI::dbGetQuery(oligoClasses::db(pd.hugene.1.0.st.v1),
  "SELECT DISTINCT meta_fsetid FROM core_mps JOIN featureSet USING(fsetid) WHERE type=1")[[1]])
current <- AnnotationDbi::keys(org.Hs.eg.db, keytype="ENTREZID")
normalize <- function(i) {
  d <- samples[[i]]
  archive <- geo(i, TRUE)
  folder <- file.path(tempdir(),ids[i])
  dir.create(folder,showWarnings=FALSE)
  stopifnot(all(d$CEL %in% untar(archive,list=TRUE)))
  untar(archive, files=d$CEL, exdir=folder)
  paths <- file.path(folder,d$CEL)
  stopifnot(all(file.exists(paths)))
  raw <- oligo::read.celfiles(filenames=paths, sampleNames=d$GSM,verbose=FALSE)
  stopifnot(identical(Biobase::sampleNames(raw),d$GSM))
  if (i<=2) {
    stopifnot(is(raw,"GeneFeatureSet"))
    x <- Biobase::exprs(oligo::rma(raw,target="core"))
    features <- intersect(rownames(x),stMain)
    chip <- hugene10sttranscriptcluster.db
  } else {
    stopifnot(is(raw,"ExpressionFeatureSet"))
    x <- Biobase::exprs(oligo::rma(raw))
    features <- grep("^[0-9]",rownames(x),value=TRUE)
    chip <- hgu219.db
  }
  stopifnot(identical(colnames(x),d$GSM),!anyDuplicated(rownames(x)))
  map <- unique(AnnotationDbi::select(chip,keys=features,keytype="PROBEID",columns="ENTREZID"))
  map <- map[!is.na(map$ENTREZID),]
  uniqueHit <- !duplicated(map$PROBEID) & !duplicated(map$PROBEID,fromLast=TRUE)
  map <- map[uniqueHit & map$ENTREZID %in% current,]
  values <- x[map$PROBEID,,drop=FALSE]
  y <- rowsum(values,map$ENTREZID,reorder=FALSE)
  y <- y / tabulate(match(map$ENTREZID,rownames(y)),nbins=nrow(y))
  keep <- rowSums(!is.finite(y))==0 & matrixStats::rowVars(y)>0
  message(ids[i],": ",ncol(y)," arrays, ",nrow(x)," RMA features, ",nrow(map),
          " mapped features, ",sum(keep)," eligible genes")
  stopifnot(any(keep),!anyNA(keep))
  y[keep,,drop=FALSE]
}
expressionByStudy <- lapply(1:3,normalize)
sortIDs <- function(x) as.character(sort(as.integer(x)))
universe <- sortIDs(Reduce(intersect,lapply(expressionByStudy,rownames)))
stopifnot(length(universe)>0,!anyDuplicated(universe),!anyNA(universe))
writeLines(universe,file.path(out,"background_entrez.txt"))
testStudy <- function(i) {
  d <- samples[[i]]
  y <- expressionByStudy[[i]][universe,,drop=FALSE]
  design <- model.matrix(~ participant + condition,data=transform(d,
    participant=factor(participant),condition=factor(condition,levels=c("baseline","recovery"))))
  stopifnot(identical(d$GSM,colnames(y)),qr(design)$rank==ncol(design))
  fit <- limma::eBayes(limma::lmFit(y,design))
  fc <- fit$coefficients[,"conditionrecovery"]
  p <- fit$p.value[,"conditionrecovery"]
  stopifnot(identical(names(p),universe),all(is.finite(p)),all(is.finite(fc)))
  q <- p.adjust(p,method="BH")
  up <- universe[q <= 0.05 & fc >= log2(1.5)]
  writeLines(up,file.path(out,paste0(ids[i],"_up_entrez.txt")))
  up
}
sets <- lapply(1:3,testStudy)
N <- length(universe)
n <- lengths(sets)
print(c(background=N,setNames(n,ids)))

# Invoke the corrected checkout's engine directly, without a build or app changes.
js <- '
import fs from "node:fs";
import {parseGeneSetInput} from "./src/utils/parser.ts";
import {computeOverlapAnalysis} from "./src/utils/stats.ts";
const read = f => fs.readFileSync("worked-example/step2/"+f+".txt","utf8");
const hygiene = {trimQuotesWhitespace:true,caseInsensitive:true,stripEnsemblVersion:false};
const sets = ["GSE126296","GSE59363","GSE250122"].map((id,i) =>
  parseGeneSetInput({id,name:id,letter:"ABC"[i],color:"#0072B2",
    rawText:read(id+"_up_entrez"),uploadedText:""},hygiene));
const a = computeOverlapAnalysis(sets,{mode:"list",customListText:read("background_entrez"),
  universeSize:0},hygiene);
if (!a.background.isValid) throw Error(a.background.warning);
console.log(JSON.stringify({N:a.background.effectiveN,sizes:sets.map(s=>s.uniqueCount),
  pairwise:a.pairwise, inclusive:a.multiSetInclusive, shared:a.coreKeys}));
'
result <- system2("node",c("--import","tsx","--input-type=module"),input=js,stdout=TRUE)
stopifnot(is.null(attr(result,"status")))
gv <- jsonlite::fromJSON(result)
stopifnot(gv$N==N,all(gv$sizes==n))
shared <- sortIDs(Reduce(intersect,sets))
k <- length(shared)
pairs <- combn(3,2)
obs <- apply(pairs,2,function(z) length(intersect(sets[[z[1]]],sets[[z[2]]])))
stopifnot(all(obs==gv$pairwise$sharedCount),identical(shared,sortIDs(gv$shared)))
# R reference: condition on every feasible A/B overlap and sum its mass
# times the exact conditional survival function for C. No truncated support.
u <- seq.int(max(0,n[1]+n[2]-N),min(n[1],n[2]))
p3 <- sum(dhyper(u,n[1],N-n[1],n[2]) *
          phyper(k-1,n[3],N-n[3],u,lower.tail=FALSE))
pp <- phyper(obs-1,n[pairs[1,]],N-n[pairs[1,]],n[pairs[2,]],lower.tail=FALSE)
q3 <- p.adjust(c(pp,p3),"BH")[4]
expected <- prod(as.numeric(n))/N^2
same <- function(x,y) length(x)==length(y) && all(abs(x-y)<=1e-8*abs(y))
stopifnot(same(gv$pairwise$pValue,pp),same(gv$pairwise$fdr,p.adjust(pp,"BH")))
print(gv$pairwise[,c("nameA","nameB","sharedCount","pValue","fdr")],row.names=FALSE)
if (k>0) {
  core <- subset(gv$inclusive,mask==7)
  stopifnot(nrow(core)==1,core$observed==k,same(core$expected,expected),
            same(core$foldEnrichment,k/expected),same(core$pValue,p3),same(core$fdr,q3))
  print(core[,c("observed","expected","foldEnrichment","pValue","fdr")],row.names=FALSE)
  print(AnnotationDbi::select(org.Hs.eg.db,keys=shared,keytype="ENTREZID",columns="SYMBOL"),row.names=FALSE)
} else {
  # The UI hides zero-count regions, which still contribute P = 1 to BH.
  print(c(observed=0,expected=expected,foldEnrichment=0,pValue=p3,fdr=q3))
}
print(c(independent_R_upper_tail=p3,inclusive_BH=q3))

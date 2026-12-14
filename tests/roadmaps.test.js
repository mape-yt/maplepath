const test = require("node:test");
const assert = require("node:assert/strict");
const options = require("../data/immigrationOptions");
const { roadmaps, findRoadmap, loadRoadmap } = require("../data/roadmaps/registry");
const { progressFor, migrateLegacyProgress, mirrorCurrentProgress, saveProgress } = require("../services/journeyProgress");

test("every advertised stream has a distinct registered roadmap", () => {
    const keys = new Set();
    for(const pathway of options.pathways){
        for(const stream of options.streams[pathway]){
            const definition = findRoadmap(pathway, stream);
            assert.ok(definition, `${pathway} / ${stream}`);
            assert.ok(!keys.has(definition.profileKey), `duplicate profile key ${definition.profileKey}`);
            keys.add(definition.profileKey);
            const roadmap = loadRoadmap(definition);
            assert.equal(roadmap.pathway, pathway);
            assert.equal(roadmap.stream, stream);
            assert.equal(roadmap.profileKey, definition.profileKey);
            assert.ok(roadmap.steps.length > 0);
            assert.deepEqual(roadmap.steps.map(step => step.order),
                roadmap.steps.map((_, index) => index + 1));
        }
    }
    assert.equal(keys.size, roadmaps.length);
    assert.equal(options.streamProvinces["Alberta Opportunity Stream (AAIP)"], "Alberta");
    assert.equal(options.streamProvinces["Skilled Worker in Manitoba (MPNP)"], "Manitoba");
    assert.equal(options.streamProvinces["BC PNP Skilled Worker (Base)"], "British Columbia");
    assert.equal(options.streamProvinces["BC PNP Skilled Worker – Express Entry BC"], "British Columbia");
    assert.equal(options.streamProvinces["Ontario Workforce Priority: TEER 0–3 (Base)"], "Ontario");
    assert.equal(options.streamProvinces["Ontario Workforce Priority: TEER 0–3 (Express Entry)"], "Ontario");
    assert.equal(options.streamProvinces["SINP International Skilled Worker: Saskatchewan Express Entry"], "Saskatchewan");
    assert.equal(options.streamProvinces["SINP International Skilled Worker: Occupations In-Demand"], "Saskatchewan");
    assert.equal(options.streamProvinces["SINP International Skilled Worker: Employment Offer"], "Saskatchewan");
    assert.equal(options.streamProvinces["NBPNP Skilled Worker: New Brunswick Experience"], "New Brunswick");
    assert.equal(options.streamProvinces["NBPNP Skilled Worker: New Brunswick Graduates"], "New Brunswick");
    assert.equal(options.streamProvinces["NBPNP Skilled Worker: New Brunswick Priority Occupations"], "New Brunswick");
    assert.equal(options.streamProvinces["NBPNP Express Entry: Employment in New Brunswick"], "New Brunswick");
    assert.equal(options.streamProvinces["NBPNP Express Entry: New Brunswick Interest"], "New Brunswick");
    assert.equal(options.streamProvinces["NSNP Skilled Worker"], "Nova Scotia");
    assert.equal(options.streamProvinces["NSNP Nova Scotia Graduate"], "Nova Scotia");
    assert.equal(options.streamProvinces["NSNP Entrepreneur"], "Nova Scotia");
    assert.equal(options.streamProvinces["NSNP Nova Scotia: Express Entry"], "Nova Scotia");
});

test("all Express Entry roadmaps contain current, sourced federal guidance", () => {
    const definitions = roadmaps.filter(item => item.pathway === "Express Entry");
    assert.equal(definitions.length, 3);

    for(const definition of definitions){
        const roadmap = loadRoadmap(definition);
        assert.equal(roadmap.schemaVersion, 2);
        assert.equal(roadmap.programStatus, "active");
        assert.equal(roadmap.lastVerifiedAt, "2026-09-30");
        assert.equal(roadmap.federalApplicationRoute, "express-entry");
        assert.equal(new URL(roadmap.officialProgramPage.url).hostname, "www.canada.ca");

        for(const step of roadmap.steps){
            assert.ok(step.description, `${definition.profileKey} step ${step.order} needs a description`);
            assert.ok(step.officialLinks.length > 0, `${definition.profileKey} step ${step.order} needs a source`);
            assert.ok(step.preparationChecklist.length > 0,
                `${definition.profileKey} step ${step.order} needs a checklist`);
            for(const link of [roadmap.officialProgramPage, ...step.officialLinks]){
                const url = new URL(link.url);
                assert.equal(url.protocol, "https:");
                assert.equal(url.hostname, "www.canada.ca");
                assert.equal(link.verifiedAt, "2026-09-30");
            }
        }
    }

    const fswp = loadRoadmap(findRoadmap("Express Entry", "Federal Skilled Worker Program (FSWP)"));
    assert.match(fswp.steps[0].description, /67 out of 100/);
    assert.match(fswp.steps[1].description, /Educational Credential Assessment/);
    assert.match(fswp.steps[2].description, /CLB 7/);
    assert.match(fswp.steps[5].description, /60 calendar days/);

    const fstp = loadRoadmap(findRoadmap("Express Entry", "Federal Skilled Trades Program (FSTP)"));
    assert.match(fstp.steps[0].description, /3,120 hours/);
    assert.match(fstp.steps[0].description, /job offer or Canadian certificate of qualification/);
    assert.match(fstp.steps[1].description, /CLB 5.*CLB 4/);
    assert.match(fstp.steps[5].description, /60 calendar days/);
});

test("new provincial guidance has official sources and valid content identifiers", () => {
    const trustedHosts = new Set([
        "www.alberta.ca", "immigratemanitoba.com", "www.canada.ca",
        "www.welcomebc.ca", "www.ontario.ca", "www.saskatchewan.ca",
        "www.gnb.ca", "www2.gnb.ca", "liveinnovascotia.com",
        "www.princeedwardisland.ca", "www.gov.nl.ca",
        "yukon.ca", "www.immigratenwt.ca"
    ]);
    for(const definition of roadmaps.filter(item => item.pathway === "Provincial Nominee Program")){
        const roadmap = loadRoadmap(definition);
        assert.equal(roadmap.schemaVersion, 2);
        assert.ok(roadmap.steps.length >= 12);
        assert.equal(roadmap.province, definition.province);
        assert.ok(["active", "limited"].includes(roadmap.programStatus));
        assert.match(roadmap.lastVerifiedAt, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(["express-entry", "non-express-entry", "route-dependent"]
            .includes(roadmap.federalApplicationRoute));
        assert.ok(roadmap.officialProgramPage);
        for(const step of roadmap.steps){
            assert.ok(["applicant", "waiting", "province", "ircc"].includes(step.type));
            assert.ok(step.description);
            assert.ok(step.officialLinks.length > 0, `${definition.profileKey} step ${step.order}`);
            const links = [
                roadmap.officialProgramPage,
                ...step.officialLinks,
                ...step.requiredDocuments.flatMap(document => document.officialLinks || []),
                ...(step.governmentTimeline?.source ? [step.governmentTimeline.source] : [])
            ];
            for(const link of links){
                const url = new URL(link.url);
                assert.equal(url.protocol, "https:");
                assert.ok(trustedHosts.has(url.hostname), url.hostname);
                assert.match(link.verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
            }
            for(const entries of [step.requiredDocuments, step.preparationChecklist]){
                const ids = entries.map(entry => entry.id);
                assert.equal(new Set(ids).size, ids.length);
                ids.forEach(id => assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/));
            }
            step.requiredDocuments.filter(document => document.requirement === "conditional")
                .forEach(document => assert.ok(document.condition));
        }
    }
    const manitoba = loadRoadmap(findRoadmap("Provincial Nominee Program", "Skilled Worker in Manitoba (MPNP)"));
    assert.match(manitoba.steps[7].description, /enhanced Express Entry nomination needs different federal steps/);
    assert.match(manitoba.steps[8].description, /not linked to Express Entry/);

    const sinpExpress = loadRoadmap(findRoadmap("Provincial Nominee Program", "SINP International Skilled Worker: Saskatchewan Express Entry"));
    const sinpDemand = loadRoadmap(findRoadmap("Provincial Nominee Program", "SINP International Skilled Worker: Occupations In-Demand"));
    const sinpOffer = loadRoadmap(findRoadmap("Provincial Nominee Program", "SINP International Skilled Worker: Employment Offer"));
    assert.equal(sinpExpress.programStatus, "limited");
    assert.equal(sinpDemand.programStatus, "limited");
    assert.equal(sinpOffer.programStatus, "limited");
    assert.match(sinpExpress.steps[4].description, /no scheduled EOI draws/);
    assert.match(sinpDemand.steps[4].description, /no scheduled EOI draws/);
    assert.match(sinpOffer.steps[3].description, /within 10 days/);

    const nbExperience = loadRoadmap(findRoadmap("Provincial Nominee Program", "NBPNP Skilled Worker: New Brunswick Experience"));
    const nbGraduate = loadRoadmap(findRoadmap("Provincial Nominee Program", "NBPNP Skilled Worker: New Brunswick Graduates"));
    const nbPriority = loadRoadmap(findRoadmap("Provincial Nominee Program", "NBPNP Skilled Worker: New Brunswick Priority Occupations"));
    const nbEmployment = loadRoadmap(findRoadmap("Provincial Nominee Program", "NBPNP Express Entry: Employment in New Brunswick"));
    const nbInterest = loadRoadmap(findRoadmap("Provincial Nominee Program", "NBPNP Express Entry: New Brunswick Interest"));
    assert.equal(nbExperience.programStatus, "limited");
    assert.equal(nbGraduate.programStatus, "limited");
    assert.equal(nbPriority.programStatus, "limited");
    assert.equal(nbEmployment.programStatus, "limited");
    assert.equal(nbInterest.programStatus, "limited");
    assert.match(nbExperience.steps[0].description, /sector and occupation exclusions/);
    assert.match(nbPriority.steps[0].description, /Government of New Brunswick-led recruitment mission/);
    assert.match(nbEmployment.steps[0].description, /past 12 months/);
    assert.match(nbInterest.steps[0].description, /letter of interest/);

    const nsSkilled = loadRoadmap(findRoadmap("Provincial Nominee Program", "NSNP Skilled Worker"));
    const nsGraduate = loadRoadmap(findRoadmap("Provincial Nominee Program", "NSNP Nova Scotia Graduate"));
    const nsEntrepreneur = loadRoadmap(findRoadmap("Provincial Nominee Program", "NSNP Entrepreneur"));
    const nsExpress = loadRoadmap(findRoadmap("Provincial Nominee Program", "NSNP Nova Scotia: Express Entry"));
    assert.equal(nsSkilled.programStatus, "limited");
    assert.equal(nsGraduate.programStatus, "limited");
    assert.equal(nsEntrepreneur.programStatus, "limited");
    assert.equal(nsExpress.programStatus, "limited");
    assert.match(nsSkilled.steps[0].description, /Occupations in Demand category currently lists no occupations/);
    assert.match(nsGraduate.steps[0].description, /32102, 32124, 33102 or 42202/);
    assert.match(nsEntrepreneur.steps[6].description, /\$2,000 provincial fee/);
    assert.match(nsExpress.steps[6].description, /\$1,000 worker-stream fee/);
});

test("Nova Scotia consolidated streams use the correct federal route", () => {
    for(const stream of ["NSNP Skilled Worker", "NSNP Nova Scotia Graduate", "NSNP Entrepreneur"]){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "non-express-entry");
        assert.ok(roadmap.steps.some(step => /non-Express Entry permanent residence application|submit the federal application/.test(step.title)));
        assert.ok(!roadmap.steps.some(step => /Accept the electronic/.test(step.title)));
    }
    const express = loadRoadmap(findRoadmap("Provincial Nominee Program", "NSNP Nova Scotia: Express Entry"));
    assert.equal(express.federalApplicationRoute, "express-entry");
    assert.ok(express.steps.some(step => /Accept the electronic/.test(step.title)));
    assert.ok(express.steps.some(step => /Express Entry permanent residence application/.test(step.title)));
});

test("PEI and Newfoundland and Labrador roadmaps preserve their federal routes", () => {
    const expressStreams = [
        "PEI PNP Express Entry",
        "NLPNP Express Entry Skilled Worker"
    ];
    const baseStreams = [
        "PEI PNP Skilled Worker in PEI",
        "PEI PNP Skilled Worker Outside Canada",
        "PEI PNP Critical Worker",
        "PEI PNP International Graduate",
        "PEI PNP Intermediate Experience",
        "PEI PNP Occupations in Demand",
        "PEI PNP Work Permit Stream",
        "NLPNP Skilled Worker",
        "NLPNP International Graduate",
        "NLPNP International Entrepreneur",
        "NLPNP International Graduate Entrepreneur"
    ];

    for(const stream of expressStreams){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "express-entry");
        assert.ok(roadmap.steps.some(step => /Accept the electronic/.test(step.title)));
    }
    for(const stream of baseStreams){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "non-express-entry");
        assert.ok(roadmap.steps.some(step => /non-Express Entry permanent residence application/.test(step.title)));
    }

    const peiOutside = loadRoadmap(findRoadmap("Provincial Nominee Program", "PEI PNP Skilled Worker Outside Canada"));
    assert.match(peiOutside.steps[1].description, /authorization/);
    const peiBusiness = loadRoadmap(findRoadmap("Provincial Nominee Program", "PEI PNP Work Permit Stream"));
    assert.match(peiBusiness.steps[5].description, /\$10,000 CAD/);
    const nlSkilled = loadRoadmap(findRoadmap("Provincial Nominee Program", "NLPNP Skilled Worker"));
    assert.match(nlSkilled.steps[5].description, /30-day/);
    const nlGraduate = loadRoadmap(findRoadmap("Provincial Nominee Program", "NLPNP International Graduate"));
    assert.match(nlGraduate.steps[0].description, /PGWP/);
});

test("Yukon and Northwest Territories roadmaps preserve program and federal routes", () => {
    const expressStreams = [
        "Yukon Express Entry",
        "NTNP Employer-Driven: NWT Express Entry"
    ];
    const baseStreams = [
        "Yukon Nominee Program Skilled Worker",
        "Yukon Nominee Program Critical Impact Worker",
        "Yukon Business Nominee Program",
        "NTNP Employer-Driven: Skilled Worker",
        "NTNP Employer-Driven: Entry Level/Semi-Skilled",
        "NTNP Francophone Stream",
        "NTNP Business Stream"
    ];

    for(const stream of expressStreams){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "express-entry");
        assert.ok(roadmap.steps.some(step => /Accept the electronic/.test(step.title)));
    }
    for(const stream of baseStreams){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "non-express-entry");
        assert.ok(roadmap.steps.some(step => /non-Express Entry permanent residence application/.test(step.title)));
    }

    const yukonWorker = loadRoadmap(findRoadmap("Provincial Nominee Program", "Yukon Nominee Program Skilled Worker"));
    assert.match(yukonWorker.steps[4].description, /December 7–18, 2026 and May 31–June 11, 2027/);
    const yukonBusiness = loadRoadmap(findRoadmap("Provincial Nominee Program", "Yukon Business Nominee Program"));
    assert.match(yukonBusiness.steps[1].description, /\$300,000/);
    const nwtEntry = loadRoadmap(findRoadmap("Provincial Nominee Program", "NTNP Employer-Driven: Entry Level\/Semi-Skilled"));
    assert.match(nwtEntry.steps[0].description, /12 months/);
    assert.match(nwtEntry.steps[6].description, /November 18, 2026/);
    const nwtFrancophone = loadRoadmap(findRoadmap("Provincial Nominee Program", "NTNP Francophone Stream"));
    assert.match(nwtFrancophone.steps[1].description, /CLB\/NCLC 5 in French and CLB 4 in English/);
    const nwtBusiness = loadRoadmap(findRoadmap("Provincial Nominee Program", "NTNP Business Stream"));
    assert.match(nwtBusiness.steps[1].description, /\$200,000/);
});

test("New Brunswick base and Express Entry pathways keep their federal routes separate", () => {
    const skilledStreams = [
        "NBPNP Skilled Worker: New Brunswick Experience",
        "NBPNP Skilled Worker: New Brunswick Graduates",
        "NBPNP Skilled Worker: New Brunswick Priority Occupations"
    ];
    const expressStreams = [
        "NBPNP Express Entry: Employment in New Brunswick",
        "NBPNP Express Entry: New Brunswick Interest"
    ];
    for(const stream of skilledStreams){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "non-express-entry");
        assert.ok(roadmap.steps.some(step => /non-Express Entry permanent residence application/.test(step.title)));
        assert.ok(!roadmap.steps.some(step => /Accept the electronic/.test(step.title)));
    }
    for(const stream of expressStreams){
        const roadmap = loadRoadmap(findRoadmap("Provincial Nominee Program", stream));
        assert.equal(roadmap.federalApplicationRoute, "express-entry");
        assert.ok(roadmap.steps.some(step => /Accept the electronic/.test(step.title)));
        assert.ok(roadmap.steps.some(step => /Express Entry permanent residence application/.test(step.title)));
    }
});

test("base and Express Entry variants use separate profile keys and federal steps", () => {
    const pairs = [
        ["BC PNP Skilled Worker (Base)", "BC PNP Skilled Worker – Express Entry BC"],
        ["Ontario Workforce Priority: TEER 0–3 (Base)", "Ontario Workforce Priority: TEER 0–3 (Express Entry)"],
        ["SINP International Skilled Worker: Occupations In-Demand", "SINP International Skilled Worker: Saskatchewan Express Entry"]
    ];
    for(const [baseName, expressName] of pairs){
        const baseDefinition = findRoadmap("Provincial Nominee Program", baseName);
        const expressDefinition = findRoadmap("Provincial Nominee Program", expressName);
        assert.notEqual(baseDefinition.profileKey, expressDefinition.profileKey);

        const base = loadRoadmap(baseDefinition);
        const express = loadRoadmap(expressDefinition);
        assert.equal(base.federalApplicationRoute, "non-express-entry");
        assert.equal(express.federalApplicationRoute, "express-entry");
        assert.ok(base.steps.some(step => /non-Express Entry permanent residence application/.test(step.title)));
        assert.ok(!base.steps.some(step => /Accept the electronic/.test(step.title)));
        assert.ok(express.steps.some(step => /Accept the electronic/.test(step.title)));
        assert.ok(express.steps.some(step => /Express Entry permanent residence application/.test(step.title)));
        assert.deepEqual(express.steps.map(step => step.order),
            express.steps.map((_, index) => index + 1));
    }

    assert.ok(!options.streams["Provincial Nominee Program"]
        .some(stream => /Human Capital Priorities|Employer Job Offer: Foreign Worker/.test(stream)));
});

test("legacy Express Entry progress migrates once and PNP streams stay separate", () => {
    const user = {
        immigrationProfile:{ pathway:"Express Entry", stream:"Canadian Experience Class (CEC)" },
        immigrationJourney:{ completedSteps:[1,2], currentStep:3 },
        journeyProgressByProfile:new Map(),
        legacyJourneyMigrated:false
    };
    assert.equal(migrateLegacyProgress(user), true);
    assert.deepEqual([...progressFor(user, "EE-CEC").completedSteps], [1,2]);
    assert.equal(migrateLegacyProgress(user), false);

    const alberta = findRoadmap("Provincial Nominee Program", "Alberta Opportunity Stream (AAIP)");
    user.immigrationProfile = {pathway:alberta.pathway, stream:alberta.stream};
    mirrorCurrentProgress(user, alberta);
    assert.deepEqual(user.immigrationJourney.completedSteps, []);
    saveProgress(user, alberta.profileKey, [1], 2);
    assert.deepEqual([...progressFor(user, "EE-CEC").completedSteps], [1,2]);
    assert.deepEqual([...progressFor(user, "PNP-AAIP-AOS").completedSteps], [1]);
    assert.deepEqual([...progressFor(user, "PNP-MPNP-SWM").completedSteps], []);
});

test("intake reviews cover every guide once and respect Yukon local deadlines",()=>{
    const {intakeReview}=require('../services/intakeReviews');
    const groups=require('../data/roadmaps/intake-reviews.json');
    assert.deepEqual(groups.flatMap(g=>g.keys).sort(), roadmaps.map(r=>r.profileKey).sort());
    const hosts=new Set(roadmaps.map(r=>new URL(loadRoadmap(r).officialProgramPage.url).hostname));
    for(const {profileKey} of roadmaps){
        const review=intakeReview(profileKey);
        assert.match(review.checkedOn,/^\d{4}-\d{2}-\d{2}$/);
        assert.ok(review.note.length>20);
        if(review.url){
            assert.equal(new URL(review.url).protocol,'https:');
            assert.ok(hosts.has(new URL(review.url).hostname));
        }
    }
    for(const key of ['PNP-YT-SW','PNP-YT-CIW','PNP-YT-EE']){
        const note=iso=>intakeReview(key,Date.parse(iso)).note;
        assert.match(note('2026-12-18T23:29:59Z'),/closing/);
        assert.match(note('2026-12-18T23:30:00Z'),/Next scheduled.*May 31/);
        assert.match(note('2027-05-31T16:00:00Z'),/closing/);
        assert.match(note('2027-06-11T23:30:00Z'),/passed/);
    }
});

const express = require("express");
const { rateLimit } = require("express-rate-limit");
const TimelineRecord = require("../models/TimelineRecord");
const Application = require("../models/Application");
const User = require("../models/User");
const { selectedApplication } = require("../services/applications");
const { roadmaps, loadRoadmap } = require("../data/roadmaps/registry");
const { POLICY, LOCATIONS, summarizeStep, communityDataMode } = require("../services/communityAnalytics");
const router = express.Router();

router.use(rateLimit({ windowMs: 60000, limit: 90, standardHeaders: "draft-8", legacyHeaders: false,
    message: { message: "Please wait a minute before refreshing community data again." } }));
router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

async function calculate(req, res, batch = false) {
    const profileKey = req.params.profileKey || req.body?.profileKey;
    const definition = roadmaps.find(r => r.profileKey === profileKey);
    const location = req.query.location || "all";
    const permitType = req.query.permitType || "all";
    if (!definition || Object.keys(req.query).some(key => !["location","permitType"].includes(key))
        || !["all","new","extension"].includes(permitType)
        || (permitType !== "all" && !["Study Permit","Work Permit"].includes(definition.pathway))
        || typeof location !== "string" || !["all", ...LOCATIONS].includes(location)) {
        return res.status(400).json({ message: "Choose a supported roadmap and location group." });
    }
    const roadmap = loadRoadmap(definition);
    const order = Number(req.params.stepOrder || req.body?.stepOrder);
    const steps = batch ? roadmap.steps : roadmap.steps.filter(s => s.order === order);
    if (!steps.length) return res.status(400).json({ message: "Unknown roadmap step." });
    try {
        const dataMode = communityDataMode();
        const query = { profileKey: definition.profileKey };
        if (!batch) query.stepOrder = order;
        // Read current records: edits cannot leave an old average behind. Legacy cache is unused.
        let records = dataMode === "community" ? await TimelineRecord.find(query)
            .select("ownerId username pathway profileKey stepOrder startedAt completedAt status durationDays context dataSource applicationId updatedAt createdAt")
            .limit(POLICY.maximumRecords + 1).lean() : [];
        if (records.length > POLICY.maximumRecords) {
            return res.status(503).json({ message: "Community data is temporarily unavailable. Please try again later." });
        }
        const user = await User.findById(req.auth.userId);
        const active = user ? await selectedApplication(user,definition) : null;
        if (dataMode === "community" && records.length) {
            // Read consent on every calculation, before even counting invalid samples.
            // A viewer may compare their own wait privately without contributing it.
            const owners = await User.find({
                _id: {$in: [...new Set(records.filter(r=>r.ownerId).map(r=>String(r.ownerId)))]},
                communityEligible: true, communitySharing: true
            }).select("_id username").lean();
            const contributors = new Map(owners.map(owner=>[String(owner._id), owner.username]));
            records = records.filter(row => row.ownerId && (row.username === req.auth.username
                ? String(row.ownerId) === String(req.auth.userId)
                : contributors.has(String(row.ownerId)) && contributors.get(String(row.ownerId)) === row.username));
            const ids = [...new Set(records.filter(row=>row.applicationId).map(row=>String(row.applicationId)))];
            const legacyOwners = [...new Set(records.filter(row=>!row.applicationId).map(row=>row.username))];
            const applications = await Application.find({profileKey:definition.profileKey,
                $or:[{_id:{$in:ids}},{username:{$in:legacyOwners},includesLegacy:true}]})
                .select("username profileKey includesLegacy permitType submissionLocation submittedOn outcome dataSource")
                .limit(POLICY.maximumRecords + 1).lean();
            if (applications.length > POLICY.maximumRecords) return res.status(503).json({message:"Community data is temporarily unavailable."});
            const byId = new Map(applications.map(app=>[String(app._id),app]));
            const byLegacyOwner = new Map(applications.filter(app=>app.includesLegacy).map(app=>[app.username,app]));
            for (const row of records) {
                const application = row.applicationId ? byId.get(String(row.applicationId)) : byLegacyOwner.get(row.username);
                if (application?.username === row.username) row.application = application;
            }
        }
        const now = new Date();
        const summaries = steps.map(step => summarizeStep(records, { definition, step,
            username: req.auth.username, location, permitType, now, dataMode,
            applicationId:active ? String(active._id) : null, includesLegacy:active?.includesLegacy }));
        if (batch) return res.json({ profileKey, methodVersion: POLICY.version, dataMode, steps: summaries });
        if (req.method === "POST") return res.json({ message: "Community statistics calculated.", average: summaries[0] });
        return res.json(summaries[0]);
    } catch (error) {
        console.error("Community analytics unavailable:", error.message);
        return res.status(503).json({ message: "Community data is temporarily unavailable. Please try again later." });
    }
}

router.get("/pathway/:profileKey", (req, res) => calculate(req, res, true));
router.post("/calculate", (req, res) => calculate(req, res));
router.get("/:profileKey/:stepOrder", (req, res) => calculate(req, res));
module.exports = router;

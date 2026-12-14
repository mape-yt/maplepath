const express = require("express");

const router = express.Router();

const {roadmaps} = require('../data/roadmaps/registry');
const {intakeReview} = require('../services/intakeReviews');
const immigrationOptions = require("../data/immigrationOptions");


// ======================================
// Get Immigration Options
// ======================================

router.get("/", (req, res) => {

    const intakeByStream = Object.fromEntries(roadmaps.map(({stream,profileKey}) => [stream,intakeReview(profileKey)]));
    res.set('Cache-Control','no-store').json({...immigrationOptions,intakeByStream});

});


module.exports = router;
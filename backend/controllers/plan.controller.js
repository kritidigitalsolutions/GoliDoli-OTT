const Plan = require("../models/plan.model");

// GET ACTIVE PLANS
exports.getPlans = async (req, res) => {
  try {
    const requestedPlanType = req.params.planType;
    const allowedPlanTypes = [
      "daily",
      "weekly",
      "monthly",
      "quarterly",
      "half_yearly",
      "yearly",
    ];

    if (requestedPlanType && !allowedPlanTypes.includes(requestedPlanType)) {
      return res.status(400).json({
        success: false,
        message: `Plan type must be one of: ${allowedPlanTypes.join(", ")}`,
      });
    }

    const plans = await Plan.find({
      isActive: true,
      planType: requestedPlanType || { $in: allowedPlanTypes },
    })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      planType: requestedPlanType || "all",
      count: plans.length,
      plans,
    });

  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

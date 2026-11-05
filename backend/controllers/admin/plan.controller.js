const Plan = require("../../models/plan.model");

// CREATE PLAN
exports.createPlan = async (req, res) => {
  try {
    const {
      name,
      price,
      duration,
      features,
      planType,
      sortOrder,
      isRecommended,
      isActive,
    } = req.body;

    let orderNumber = Number(sortOrder);
    if (isNaN(orderNumber) || orderNumber < 1) {
      // Auto-assign next highest available order
      const maxPlan = await Plan.findOne().sort("-sortOrder");
      orderNumber = maxPlan && maxPlan.sortOrder ? maxPlan.sortOrder + 1 : 1;
    } else {
      // Check if sortOrder is already assigned to another plan
      const existingOrderPlan = await Plan.findOne({ sortOrder: orderNumber });
      if (existingOrderPlan) {
        return res.status(400).json({
          success: false,
          message: `Display Order #${orderNumber} is already assigned to "${existingOrderPlan.name}". Please choose a different order.`,
        });
      }
    }

    const plan = await Plan.create({
      name,
      price,
      duration,
      features,
      planType,
      sortOrder: orderNumber,
      isRecommended,
      isActive,
    });

    res.status(201).json({
      success: true,
      message: "Plan created successfully",
      plan,
    });

  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

// UPDATE PLAN
exports.updatePlan = async (req, res) => {
  try {
    if (req.body.sortOrder !== undefined) {
      const orderNumber = Number(req.body.sortOrder);
      if (!isNaN(orderNumber) && orderNumber > 0) {
        const existingOrderPlan = await Plan.findOne({
          sortOrder: orderNumber,
          _id: { $ne: req.params.id },
        });

        if (existingOrderPlan) {
          return res.status(400).json({
            success: false,
            message: `Display Order #${orderNumber} is already assigned to "${existingOrderPlan.name}". Please choose a different order.`,
          });
        }
      }
    }

    const plan = await Plan.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    res.json({
      success: true,
      message: "Plan updated successfully",
      plan,
    });

  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

// DELETE PLAN
exports.deletePlan = async (req, res) => {
  try {
    const plan = await Plan.findByIdAndDelete(req.params.id);

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    res.json({
      success: true,
      message: "Plan deleted successfully",
    });

  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

// GET ALL PLANS (ADMIN)
exports.getAllPlans = async (req, res) => {
  try {
    const plans = await Plan.find().sort({ createdAt: -1 });

    res.json({
      success: true,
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

# AI/ML Service Layer (Reserved for Phase 2+)

This package is intentionally reserved as the dedicated integration boundary for EcoShare AI's machine learning and intelligent matching capabilities in later phases:

- **Donation-to-NGO Matching & Ranking**: Scoring surplus food listings against NGO capacity, refrigeration needs, expiry urgency, and geographic proximity.
- **Demand Forecasting**: Leveraging the `demand_history` MongoDB collection to forecast regional food demand and optimal redistribution windows.
- **Spoilage & Priority Risk Scoring**: Estimating urgency scores based on food category, preparation time, and storage conditions.

Existing legacy ML experimentation scripts in `../backend/ml/` remain preserved for reference.

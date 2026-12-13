import unittest

from career_radar.collected_review import review_occurrence, skill_occurrences
from career_radar.normalise import Skill


class CollectedReviewTests(unittest.TestCase):
    def check_phrase(self, text, skill, phrase):
        start = text.index(phrase)
        return review_occurrence(text, skill, start, start + len(phrase))

    def test_generic_orchestration_does_not_assert_airflow(self):
        result = self.check_phrase("Experience in container orchestration using Kubernetes.", "airflow", "orchestration")
        self.assertEqual(result["suggested_decision"], "exclude_suggestion")

    def test_customer_service_does_not_assert_customer_analytics(self):
        result = self.check_phrase("Provide an excellent customer experience.", "customer_analytics", "customer experience")
        self.assertEqual(result["suggested_classification"], "unsupported_domain_alias")

    def test_hiring_disclosure_is_not_machine_learning_requirement(self):
        text = "Automated Employment Decision Tools may use machine learning for hiring."
        result = self.check_phrase(text, "machine_learning", "machine learning")
        self.assertEqual(result["suggested_decision"], "exclude_suggestion")

    def test_every_occurrence_retained_when_first_is_boilerplate(self):
        text = "Our AWS product is global. Required qualifications SQL and AWS."
        rows = skill_occurrences(text, Skill("aws", "AWS", "Cloud", ("aws",)))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1]["suggested_classification"], "required")
        for r in rows:
            self.assertEqual(text[r["start"]:r["end"]], r["source_phrase"])

    def test_preferred_heading_is_not_mandatory(self):
        text = "Preferred qualifications: Experience with Python."
        result = self.check_phrase(text, "python", "Python")
        self.assertEqual(result["suggested_classification"], "preferred")

    def test_negated_and_mixed_requirements_remain_flagged(self):
        for text in ["Python is not required.", "Python is required and SQL is preferred."]:
            self.assertEqual(self.check_phrase(text, "python", "Python")["suggested_decision"], "needs_review")

    def test_backend_kotlin_does_not_assert_mobile_development(self):
        result = self.check_phrase("Build backend APIs using Kotlin.", "mobile", "Kotlin")
        self.assertEqual(result["suggested_decision"], "needs_review")

    def test_stack_mention_is_not_required_skill(self):
        result = self.check_phrase("Our Tech Stack: React and Java.", "react", "React")
        self.assertEqual(result["suggested_classification"], "technology_stack")

    def test_invalid_span_rejected(self):
        with self.assertRaises(ValueError):
            review_occurrence("SQL", "sql", -1, 3)

    def test_role_privacy_duties_are_not_treated_as_hiring_notice(self):
        text = "Responsibilities: Develop the data protection and privacy policy for our products."
        result = self.check_phrase(text, "gdpr", "data protection")
        self.assertEqual(result["suggested_decision"], "role_evidence_suggestion")

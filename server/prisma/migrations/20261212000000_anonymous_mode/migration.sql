-- F-16: anonymous mode. Adds an anonymous flag to Survey. The respondentId stays
-- non-nullable because the unique key (surveyId, respondentId) prevents duplicates;
-- the owner's view hides respondent identity for anonymous surveys.

ALTER TABLE "Survey" ADD COLUMN "anonymous" BOOLEAN NOT NULL DEFAULT false;

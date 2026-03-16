import uuid
from typing import Dict, Optional

from api.models.schemas import JobStatus, JobStage


class JobManager:
    def __init__(self):
        self._jobs: Dict[str, JobStatus] = {}

    def create_job(self, prompt: str) -> str:
        job_id = str(uuid.uuid4())
        self._jobs[job_id] = JobStatus(
            job_id=job_id,
            stage=JobStage.QUEUED,
            progress=0.0,
            message=f"Queued: {prompt}",
        )
        return job_id

    def get_job(self, job_id: str) -> Optional[JobStatus]:
        return self._jobs.get(job_id)

    def update_job(self, job_id: str, **kwargs):
        if job_id in self._jobs:
            current = self._jobs[job_id]
            self._jobs[job_id] = current.model_copy(update=kwargs)

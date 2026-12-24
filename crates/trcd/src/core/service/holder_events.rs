//! Holder connections: queued commands flushed on connect, output routed to the attached app, status turned into
//! session events, and the end of a holder (US-1.9.4).

use trc_protocol::frame::{Frame, FrameKind};
use trc_protocol::{ServerMessage, SessionActivity, SessionChange, SessionId, SessionState};

use super::Core;
use crate::frame_io::{FrameReader, FrameSender};
use crate::holder::protocol::HolderEvent;
use crate::ipc::Stream;
use crate::time::now_millis;

impl Core {
    pub(super) fn on_holder_connected(&mut self, session: &SessionId, stream: Stream) {
        let Some(link) = self.holders.get_mut(session) else {
            return;
        };
        let (read, write) = stream.into_split();
        let (sender, _writer) = FrameSender::spawn(write);
        for frame in link.pending.drain(..) {
            sender.send(frame);
        }
        link.sender = Some(sender);
        self.spawn_holder_reader(session.clone(), FrameReader::new(read));
    }

    pub(super) fn on_holder_failed(&mut self, session: &SessionId, reason: &str) {
        self.strand_attachments(session);
        tracing::warn!(session = %session.0, error = reason, "holder failed to start");
        if self.registry.get(session).is_some_and(|record| record.closing) {
            return self.forget(session);
        }
        self.refuse_waiting_attaches(session);
        let Some(record) = self.registry.get_mut(session) else {
            return self.drop_attachments(session);
        };
        record.info.state = SessionState::FailedToStart;
        record.info.failure = Some(format!("the session process could not start: {reason}"));
        record.info.pid = None;
        let info = record.info.clone();
        self.persist(session);
        self.broadcast(&ServerMessage::SessionEvent {
            change: SessionChange::Updated { session: info },
        });
    }

    pub(super) fn on_holder_frame(&mut self, session: &SessionId, frame: &Frame) {
        match frame.kind {
            FrameKind::Output => self.route_output(session, frame.stream, &frame.payload),
            FrameKind::Control => self.on_holder_event(session, &frame.payload),
            _ => {}
        }
    }

    pub(super) fn on_holder_closed(&mut self, session: &SessionId) {
        self.strand_attachments(session);
        let Some(record) = self.registry.get_mut(session) else {
            return self.drop_attachments(session);
        };
        if record.closing {
            return self.forget(session);
        }
        let _ = crate::ipc::remove_endpoint(&self.context.run.holder_socket(session));
        if self.ended_holders.may_return(session, now_millis()) {
            self.recover_in_place(session);
        } else {
            self.on_holder_failed(session, "its holder kept ending, so it was not started again");
        }
    }

    fn on_holder_event(&mut self, session: &SessionId, payload: &[u8]) {
        let Ok(event) = serde_json::from_slice::<HolderEvent>(payload) else {
            return;
        };
        match event {
            HolderEvent::Status { status } => {
                if let Some(info) = self.registry.apply_status(session, &status) {
                    self.persist(session);
                    self.broadcast(&ServerMessage::SessionEvent {
                        change: SessionChange::Updated { session: info },
                    });
                }
            }
            HolderEvent::Hello { proto, .. } => {
                if let Some(holder) = self.holders.get_mut(session) {
                    holder.proto = proto.unwrap_or(1);
                }
            }
            HolderEvent::Exiting => {}
            HolderEvent::Bell => self.broadcast_activity(session, SessionActivity::Bell),
            HolderEvent::CommandFinished { exit_code, duration_ms } => {
                self.broadcast_activity(session, SessionActivity::CommandFinished { exit_code, duration_ms });
            }
            other => self.on_attachment_event(session, other),
        }
    }
}

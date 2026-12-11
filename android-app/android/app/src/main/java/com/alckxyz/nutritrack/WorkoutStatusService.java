package com.alckxyz.nutritrack;

import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.ServiceCompat;

/**
 * Servicio en primer plano mientras dura el entrenamiento. Sirve para que Android
 * pinte TODA la notificación con el verde de NutriTrack (solo colorea entera la
 * notificación de un servicio en primer plano) y, de paso, para que no cierre la
 * app en segundo plano a mitad del entrenamiento.
 */
public class WorkoutStatusService extends Service {

    /** true mientras el servicio está en primer plano. */
    static volatile boolean running = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = WorkoutNotifications.lastStatus;
        if (n == null) {
            // No hay nada que mostrar: hay que llamar a startForeground igualmente
            n = WorkoutNotifications.buildStatus(this, "NutriTrack", "Entrenamiento en curso", null, 0, "exercise", 0, 0);
        }
        int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        try {
            ServiceCompat.startForeground(this, WorkoutNotifications.ID_STATUS, n, type);
            running = true;
        } catch (Exception e) {
            // Si Android no deja ponerlo en primer plano, la notificación se queda como antes
            running = false;
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
